import { cookies } from 'next/headers';
import { hasAdminApiSession } from '@/lib/admin-api';
import { portalDb } from '@/lib/portal';
import { hashSecret, randomSecret } from '@/lib/portal-crypto';
import {
  exchangeInstagramCode,
  hasAutomationScopes,
  instagramProfile,
  INSTAGRAM_OAUTH_STATE_TTL_MS,
  INSTAGRAM_PUBLISH_SCOPE,
  smartBrewAuthorizationUrl,
} from '@/lib/instagram-login';
import { InstagramAuthorizationRevokedError } from './instagram-authorization-guard';
import { saveSmartBrewInstagramCredential } from '@/lib/smartbrew-instagram-credential';

export const SMARTBREW_OAUTH_STATE_COOKIE = 'smartbrew_instagram_admin_oauth';

function reservedAccountId() {
  const id = process.env.INSTAGRAM_ACCOUNT_ID;
  return id && /^\d+$/.test(id) ? id : null;
}

export async function beginSmartBrewInstagramAuthorization() {
  if (!await hasAdminApiSession()) throw new Error('Unauthorized');
  if (!reservedAccountId()) throw new Error('Instagram account is not configured');
  const jar = await cookies();
  const session = jar.get('session')?.value;
  if (!session) throw new Error('Unauthorized');
  const state = `sb-${randomSecret()}`;
  const url = smartBrewAuthorizationUrl(state);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + INSTAGRAM_OAUTH_STATE_TTL_MS);
  const sessionHash = hashSecret(session);
  await portalDb.$transaction(async tx => {
    await tx.smartBrewInstagramOAuthState.deleteMany({ where: { OR: [{ sessionHash }, { expiresAt: { lte: now } }] } });
    await tx.smartBrewInstagramOAuthState.create({ data: { stateHash: hashSecret(state), sessionHash, createdAt: now, expiresAt } });
  });
  jar.set(SMARTBREW_OAUTH_STATE_COOKIE, state, {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax',
    path: '/api/instagram/callback', maxAge: INSTAGRAM_OAUTH_STATE_TTL_MS / 1000,
  });
  return url;
}

export async function completeSmartBrewInstagramAuthorization(params: URLSearchParams) {
  const state = params.get('state') || '';
  if (!/^sb-[a-f0-9]{64}$/.test(state)) return 'invalid_state';
  let stage = 'session';
  try {
    if (!await hasAdminApiSession()) return 'invalid_state';
    const jar = await cookies();
    const session = jar.get('session')?.value;
    if (!session || jar.get(SMARTBREW_OAUTH_STATE_COOKIE)?.value !== state) return 'invalid_state';
    jar.set(SMARTBREW_OAUTH_STATE_COOKIE, '', {
      httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax',
      path: '/api/instagram/callback', maxAge: 0,
    });

    stage = 'consume_state';
    const stateHash = hashSecret(state);
    const sessionHash = hashSecret(session);
    const stored = await portalDb.smartBrewInstagramOAuthState.findUnique({ where: { stateHash } });
    if (!stored || stored.sessionHash !== sessionHash) return 'invalid_state';
    const consumed = await portalDb.smartBrewInstagramOAuthState.deleteMany({ where: { stateHash, sessionHash, expiresAt: { gt: new Date() } } });
    if (consumed.count !== 1) return 'invalid_state';

    if (params.has('error')) return 'denied';
    const code = params.get('code');
    if (!code || code.length > 4096) return 'failed';
    const accountId = reservedAccountId();
    if (!accountId) return 'configuration';

    stage = 'exchange_token';
    const token = await exchangeInstagramCode(code);
    stage = 'profile';
    const profile = await instagramProfile(token.token);
    if (token.subjectId && token.subjectId !== profile.id) {
      console.warn('[SmartBrew Instagram OAuth] authorization_failed', { stage: 'subject_mismatch' });
      return 'failed';
    }
    if (accountId !== profile.user_id) return 'wrong_account';
    if (!hasAutomationScopes(token.grantedScopes) || !token.grantedScopes.includes(INSTAGRAM_PUBLISH_SCOPE)) return 'permissions';
    if (!await hasAdminApiSession()) return 'invalid_state';
    stage = 'save_credential';
    await saveSmartBrewInstagramCredential({ token: token.token, expiresAt: token.expiresAt, subjectId: profile.id, authorizedAt: stored.createdAt });
    return 'connected';
  } catch (error) {
    // Never include raw provider errors, OAuth codes, token response bodies or Prisma arguments.
    console.warn('[SmartBrew Instagram OAuth] authorization_failed', { stage, revoked: error instanceof InstagramAuthorizationRevokedError });
    return error instanceof InstagramAuthorizationRevokedError ? 'revoked' : 'failed';
  }
}
