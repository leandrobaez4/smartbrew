import { z } from 'zod';

export const INSTAGRAM_OAUTH_STATE_TTL_MS = 10 * 60_000;
export const INSTAGRAM_BASIC_SCOPE = 'instagram_business_basic';
export const INSTAGRAM_PUBLISH_SCOPE = 'instagram_business_content_publish';
export const INSTAGRAM_AUTOMATION_SCOPES = [
  INSTAGRAM_BASIC_SCOPE,
  'instagram_business_manage_messages',
  'instagram_business_manage_comments',
] as const;

export function hasAutomationScopes(grantedScopes: readonly string[]) {
  return INSTAGRAM_AUTOMATION_SCOPES.every(scope => grantedScopes.includes(scope));
}

export function instagramLoginConfig() {
  const clientId = process.env.INSTAGRAM_OAUTH_CLIENT_ID;
  const clientSecret = process.env.INSTAGRAM_OAUTH_CLIENT_SECRET;
  const origin = new URL(process.env.INSTAGRAM_PORTAL_ORIGIN || 'https://www.smartbrew.tech');
  if (origin.protocol !== 'https:' && !(process.env.NODE_ENV !== 'production' && origin.hostname === 'localhost')) throw new Error('Invalid portal origin');
  if (!clientId || !clientSecret || !/^[a-f0-9]{64}$/i.test(process.env.INSTAGRAM_TOKEN_ENCRYPTION_KEY || '')) throw new Error('Instagram login is not configured');
  const version = process.env.INSTAGRAM_OAUTH_API_VERSION || 'v21.0';
  if (!/^v\d+\.0$/.test(version)) throw new Error('Invalid API version');
  return { clientId, clientSecret, origin: origin.origin, redirectUri: `${origin.origin}/api/instagram/callback`, version };
}

export function authorizationUrl(state: string, reviewPublishing = false) {
  const scopes = reviewPublishing ? [INSTAGRAM_BASIC_SCOPE, INSTAGRAM_PUBLISH_SCOPE] : INSTAGRAM_AUTOMATION_SCOPES;
  return scopedAuthorizationUrl(state, scopes);
}

export function smartBrewAuthorizationUrl(state: string) {
  return scopedAuthorizationUrl(state, [...INSTAGRAM_AUTOMATION_SCOPES, INSTAGRAM_PUBLISH_SCOPE]);
}

function scopedAuthorizationUrl(state: string, scopes: readonly string[]) {
  const config = instagramLoginConfig();
  const url = new URL('https://www.instagram.com/oauth/authorize');
  url.search = new URLSearchParams({ client_id: config.clientId, redirect_uri: config.redirectUri, response_type: 'code', scope: scopes.join(','), state, enable_fb_login: '0', force_reauth: 'true' }).toString();
  return url.toString();
}

async function json(url: string, init?: RequestInit) {
  // Never propagate provider errors: they may contain credentials or user data.
  try {
    const response = await fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(15000), redirect: 'error' });
    const data = await response.json();
    if (!response.ok || data.error) throw new Error();
    return data;
  } catch { throw new Error('Instagram request failed'); }
}

// Meta documents a comma-separated permission list in the short-lived token
// response. Some SDK responses expose an array; never infer granted scopes
// from the authorization URL when this information is absent.
const grantedPermissions = z.union([z.string(), z.array(z.string())]).optional().transform(value => {
  const permissions = typeof value === 'string' ? value.split(',') : value ?? [];
  const known: readonly string[] = [...INSTAGRAM_AUTOMATION_SCOPES, INSTAGRAM_PUBLISH_SCOPE];
  return [...new Set(permissions.map(permission => permission.trim()).filter(permission => known.includes(permission)))];
});
const longLivedToken = z.object({ access_token: z.string().min(1), expires_in: z.number().positive().max(90 * 86400) });

export async function exchangeInstagramCode(code: string) {
  const c = instagramLoginConfig();
  const shortItem = z.object({
    access_token: z.string().min(1),
    user_id: z.string().regex(/^\d+$/).optional(),
    permissions: grantedPermissions,
  });
  const shortPayload = await json('https://api.instagram.com/oauth/access_token', {
    method: 'POST', body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, grant_type: 'authorization_code', redirect_uri: c.redirectUri, code }),
  });
  // Meta currently wraps the response in data[]. Keep the former flat shape
  // compatible while existing deployments transition.
  const short = z.union([
    z.object({ data: z.array(shortItem).length(1) }).transform(value => value.data[0]),
    shortItem,
  ]).parse(shortPayload);
  const url = new URL('https://graph.instagram.com/access_token');
  url.search = new URLSearchParams({ grant_type: 'ig_exchange_token', client_secret: c.clientSecret, access_token: short.access_token }).toString();
  const long = longLivedToken.parse(await json(url.toString()));
  return {
    token: long.access_token,
    expiresAt: new Date(Date.now() + long.expires_in * 1000),
    subjectId: short.user_id || null,
    grantedScopes: short.permissions,
  };
}

export async function refreshInstagramAccessToken(token: string) {
  const url = new URL('https://graph.instagram.com/refresh_access_token');
  url.search = new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: token }).toString();
  const refreshed = longLivedToken.parse(await json(url.toString()));
  return { token: refreshed.access_token, expiresAt: new Date(Date.now() + refreshed.expires_in * 1000) };
}

export async function instagramProfile(token: string) {
  const { version } = instagramLoginConfig();
  const data = await json(`https://graph.instagram.com/${version}/me?fields=id,user_id,username`, { headers: { Authorization: `Bearer ${token}` } });
  const profile = z.object({
    id: z.string().regex(/^\d+$/),
    user_id: z.string().regex(/^\d+$/),
    username: z.string().min(1).max(100),
  });
  return z.union([
    z.object({ data: z.array(profile).length(1) }).transform(value => value.data[0]),
    profile,
  ]).parse(data);
}
