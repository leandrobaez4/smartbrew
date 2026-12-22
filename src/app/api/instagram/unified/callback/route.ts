import { NextRequest, NextResponse } from 'next/server';
import { portalDb, portalSession } from '@/lib/portal';
import { personalFlowWorkspace } from '@/lib/flow-workspace';
import { guardInstagramOAuthCompletion, InstagramAuthorizationRevokedError } from '@/lib/instagram-authorization-guard';
import { hashSecret, randomSecret, sealToken } from '@/lib/portal-crypto';
import { INSTAGRAM_OAUTH_STATE_TTL_MS } from '@/lib/instagram-login';
import { instagramPortalOriginForHost } from '@/lib/instagram-portal-origin';
import { instagramSubjectHash } from '@/lib/instagram-signed-request';
import { exchangeUnifiedInstagramCode, instagramUnifiedConfig, InstagramUnifiedLoginError } from '@/lib/instagram-unified-login';
import { subscribeInstagramAutomation } from '@/lib/instagram-messaging-api';

class AccountMismatch extends Error {}

export async function GET(request: NextRequest) {
  const origin = instagramPortalOriginForHost(request.headers.get('host') ?? request.nextUrl.host);
  if (!origin) return new NextResponse('Invalid portal origin', { status: 400 });
  try { instagramUnifiedConfig(origin); } catch { return new NextResponse('Instagram Unified Login is not configured', { status: 503 }); }
  const back = (status: string) => {
    const response = NextResponse.redirect(`${origin}/portal/instagram?view=settings&status=${status}`);
    response.headers.set('Cache-Control', 'no-store');
    response.headers.set('Referrer-Policy', 'no-referrer');
    return response;
  };

  const state = request.nextUrl.searchParams.get('state') ?? '';
  const session = await portalSession();
  if (!session || session.member.reviewExpiresAt || !await personalFlowWorkspace(session) || !session.oauthExpiresAt || !/^ul-[a-f0-9]{64}$/.test(state)) return back('invalid_state');
  const oauthStartedAt = new Date(session.oauthExpiresAt.getTime() - INSTAGRAM_OAUTH_STATE_TTL_MS);
  const pending = hashSecret(`ul-pending-${randomSecret()}`);
  const used = await portalDb.portalSession.updateMany({ where: { tokenHash: session.tokenHash, memberId: session.memberId, oauthStateHash: hashSecret(state), oauthExpiresAt: { gt: new Date() }, expiresAt: { gt: new Date() } }, data: { oauthStateHash: pending } });
  if (!used.count) return back('invalid_state');
  if (request.nextUrl.searchParams.has('error')) return back('denied');
  const code = request.nextUrl.searchParams.get('code');
  if (!code || code.length > 4096) return back('unified_failed');

  try {
    const token = await exchangeUnifiedInstagramCode(code, origin);
    const reserved = [process.env.INSTAGRAM_ACCOUNT_ID, process.env.INSTAGRAM_DELETE_FACEBOOK_ACCOUNT_ID];
    if (reserved.includes(token.instagramId) || reserved.includes(token.subjectId) || token.username.toLowerCase() === 'smartbrewmrl') return back('reserved');
    const unifiedSubjectIdHash = instagramSubjectHash(token.subjectId);

    // Protect the original workspace and reject unauthorized account switching
    // before making a subscription request on the new credential.
    const previous = await portalDb.instagramConnection.findUnique({ where: { memberId: session.memberId }, select: { instagramId: true, authorizedAt: true, unifiedSubjectIdHash: true, clientBusinessId: true } });
    if (previous && (previous.instagramId !== token.instagramId || (previous.unifiedSubjectIdHash && previous.unifiedSubjectIdHash !== unifiedSubjectIdHash) || (previous.clientBusinessId && previous.clientBusinessId !== token.clientBusinessId))) return back('unified_account_mismatch');
    if (previous && previous.authorizedAt >= oauthStartedAt) return back('unified_failed');
    const otherOwner = await portalDb.instagramConnection.findUnique({ where: { instagramId: token.instagramId }, select: { memberId: true } });
    if (otherOwner && otherOwner.memberId !== session.memberId) return back('unified_account_mismatch');
    await subscribeInstagramAutomation(token.token, token.instagramId, 'UNIFIED');

    const encryptedToken = sealToken(token.token, session.memberId);
    await portalDb.$transaction(async tx => {
      // Both subject and account guard rows serialize with revocation callbacks.
      for (const id of [...new Set([token.subjectId, token.instagramId])].sort((a, b) => instagramSubjectHash(a).localeCompare(instagramSubjectHash(b)))) await guardInstagramOAuthCompletion(tx, id, oauthStartedAt);
      const active = await tx.portalMember.updateMany({ where: { id: session.memberId, disabled: false, ownsFlowWorkspace: true, reviewExpiresAt: null }, data: { loginAttempts: { increment: 0 } } });
      if (!active.count) throw Error('Member inactive');
      const completed = await tx.portalSession.updateMany({ where: { tokenHash: session.tokenHash, memberId: session.memberId, oauthStateHash: pending, oauthExpiresAt: { gt: new Date() }, expiresAt: { gt: new Date() } }, data: { oauthStateHash: null, oauthExpiresAt: null } });
      if (!completed.count) throw Error('Authorization cancelled');
      const current = await tx.instagramConnection.findUnique({ where: { memberId: session.memberId }, select: { instagramId: true, metaSubjectIdHash: true, authorizedAt: true, unifiedSubjectIdHash: true, clientBusinessId: true, loginType: true, legacyAuthorizationEndedAt: true } });
      if (current && current.authorizedAt >= oauthStartedAt) throw Error('Authorization superseded');
      if (current && (current.instagramId !== token.instagramId || (current.unifiedSubjectIdHash && current.unifiedSubjectIdHash !== unifiedSubjectIdHash) || (current.clientBusinessId && current.clientBusinessId !== token.clientBusinessId))) throw new AccountMismatch();
      if (token.expiresAt <= new Date()) throw Error('Authorization expired');
      const credentials = {
        instagramId: token.instagramId, username: token.username,
        // Retain the legacy app-scoped subject for prior-generation data
        // deletion, even while Unified is the active credential provider.
        metaSubjectIdHash: current?.metaSubjectIdHash ?? instagramSubjectHash(token.instagramId),
        legacyAuthorizationEndedAt: current?.loginType === 'INSTAGRAM' ? oauthStartedAt : current?.legacyAuthorizationEndedAt ?? null,
        loginType: 'UNIFIED', unifiedSubjectIdHash, clientBusinessId: token.clientBusinessId, loginConfigId: token.loginConfigId,
        encryptedToken, expiresAt: token.expiresAt, authorizedAt: oauthStartedAt, grantedScopes: token.grantedScopes,
        webhookSubscribed: true, automationEnabled: false,
      };
      await tx.instagramConnection.upsert({ where: { memberId: session.memberId }, create: { memberId: session.memberId, ...credentials }, update: credentials });
    });
    return back('unified_connected');
  } catch (error) {
    if (error instanceof InstagramUnifiedLoginError) {
      if (error.reason === 'multiple_accounts') return back('unified_multiple_accounts');
      if (error.reason === 'insufficient_permissions') return back('unified_insufficient_permissions');
    }
    if (error instanceof AccountMismatch) return back('unified_account_mismatch');
    return back(error instanceof InstagramAuthorizationRevokedError ? 'revoked' : 'unified_failed');
  }
}
