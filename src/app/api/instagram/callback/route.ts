import { NextRequest, NextResponse } from 'next/server';
import { portalDb, portalSession } from '@/lib/portal';
import { personalFlowWorkspace } from '@/lib/flow-workspace';
import { guardInstagramOAuthCompletion, InstagramAuthorizationRevokedError } from '@/lib/instagram-authorization-guard';
import { hashSecret, randomSecret, sealToken } from '@/lib/portal-crypto';
import { exchangeInstagramCode, instagramLoginConfig, instagramProfile, INSTAGRAM_OAUTH_STATE_TTL_MS } from '@/lib/instagram-login';
import { instagramPortalOrigin, instagramPortalOriginForHost } from '../../../../lib/instagram-portal-origin';
import { instagramSubjectHash } from '../../../../lib/instagram-signed-request';
import { completeSmartBrewInstagramAuthorization } from '@/lib/smartbrew-instagram-oauth';

export async function GET(request: NextRequest) {
  let origin: string | null;
  try {
    origin = instagramPortalOriginForHost(request.headers.get('host') ?? request.nextUrl.host);
    if (origin) instagramLoginConfig(origin);
  } catch { return new NextResponse('Instagram login is not configured', { status: 503 }); }
  if (!origin) return new NextResponse('Invalid portal origin', { status: 400 });
  const state = request.nextUrl.searchParams.get('state') || '';
  if (state.startsWith('sb-')) {
    if (origin !== instagramPortalOrigin()) return new NextResponse('Invalid portal origin', { status: 400 });
    const status = await completeSmartBrewInstagramAuthorization(request.nextUrl.searchParams);
    const response = NextResponse.redirect(`${origin}/admin/instagram?smartbrew=${status}`);
    response.headers.set('Cache-Control', 'no-store');
    response.headers.set('Referrer-Policy', 'no-referrer');
    return response;
  }
  const back = (status: string) => {
    const response = NextResponse.redirect(`${origin}/portal/instagram?status=${status}`);
    response.headers.set('Cache-Control', 'no-store');
    response.headers.set('Referrer-Policy', 'no-referrer');
    return response;
  };
  const session = await portalSession();
  if (!session || !await personalFlowWorkspace(session) || !session.oauthExpiresAt || !/^[a-f0-9]{64}$/.test(state)) return back('invalid_state');
  const oauthStartedAt = new Date(session.oauthExpiresAt.getTime() - INSTAGRAM_OAUTH_STATE_TTL_MS);
  // Bind to the logged-in browser AND consume once, before exchanging the code.
  const pending = hashSecret(randomSecret());
  const used = await portalDb.portalSession.updateMany({ where: { tokenHash: session.tokenHash, oauthStateHash: hashSecret(state), oauthExpiresAt: { gt: new Date() } }, data: { oauthStateHash: pending } });
  if (!used.count) return back('invalid_state');
  if (request.nextUrl.searchParams.has('error')) return back('denied');
  const code = request.nextUrl.searchParams.get('code');
  if (!code || code.length > 4096) return back('failed');
  try {
    const token = await exchangeInstagramCode(code, origin);
    const profile = await instagramProfile(token.token);
    if (token.subjectId && token.subjectId !== profile.id) return back('failed');
    // Prevent a portal member from linking an environment-backed production account.
    const reservedAccounts = [process.env.INSTAGRAM_ACCOUNT_ID, process.env.INSTAGRAM_DELETE_FACEBOOK_ACCOUNT_ID];
    if (reservedAccounts.includes(profile.user_id) || reservedAccounts.includes(profile.id) || profile.username.toLowerCase() === 'smartbrewmrl') return back('reserved');
    const encryptedToken = sealToken(token.token, session.memberId);
    const metaSubjectIdHash = instagramSubjectHash(profile.id);
    await portalDb.$transaction(async tx => {
      await guardInstagramOAuthCompletion(tx, profile.id, oauthStartedAt);
      // Serialize with member revocation, and re-check session after the network calls.
      const active = await tx.portalMember.updateMany({ where: { id: session.memberId, disabled: false, ownsFlowWorkspace: true, OR: [{ reviewExpiresAt: null }, { reviewExpiresAt: { gt: new Date() }, reviewTokenHash: { not: null } }] }, data: { disabled: false } });
      if (!active.count) throw new Error('Member disabled');
      // Lock and consume the in-flight attempt. Disconnect/logout/new login can cancel it.
      const completed = await tx.portalSession.updateMany({ where: { tokenHash: session.tokenHash, oauthStateHash: pending, oauthExpiresAt: { gt: new Date() }, expiresAt: { gt: new Date() } }, data: { oauthStateHash: null, oauthExpiresAt: null } });
      if (!completed.count) throw new Error('Connection cancelled');
      const previous = await tx.instagramConnection.findUnique({ where: { memberId: session.memberId }, select: { id: true, instagramId: true, metaSubjectIdHash: true, authorizedAt: true, loginType: true } });
      // Reject callbacks from an older authorization on another session. Even
      // if the account has changed, its rules and history must stay isolated.
      if (previous && previous.authorizedAt >= oauthStartedAt) throw new Error('Authorization superseded');
      // Unified accounts cannot silently downgrade to Instagram Login and lose
      // their business-scoped authorization or historical deletion mapping.
      if (previous?.loginType === 'UNIFIED') throw new Error('Unified connection requires Unified Login');
      if (previous && (previous.instagramId !== profile.user_id || previous.metaSubjectIdHash !== metaSubjectIdHash)) {
        await tx.instagramConnection.delete({ where: { id: previous.id } });
      }
      const credentials = {
        instagramId: profile.user_id, metaSubjectIdHash, username: profile.username,
        encryptedToken, expiresAt: token.expiresAt, authorizedAt: oauthStartedAt,
        grantedScopes: token.grantedScopes, webhookSubscribed: false, automationEnabled: false,
      };
      await tx.instagramConnection.upsert({
        where: { memberId: session.memberId },
        create: { memberId: session.memberId, ...credentials },
        update: credentials,
      });
    });
    return back('connected');
  } catch (error) { return back(error instanceof InstagramAuthorizationRevokedError ? 'revoked' : 'failed'); }
}
