import { z } from 'zod';
import { instagramPortalOrigin, requireInstagramPortalOrigin } from './instagram-portal-origin';

export const INSTAGRAM_OAUTH_STATE_TTL_MS = 10 * 60_000;
export const INSTAGRAM_BASIC_SCOPE = 'instagram_business_basic';
export const INSTAGRAM_PUBLISH_SCOPE = 'instagram_business_content_publish';
export const INSTAGRAM_AUTOMATION_SCOPES = [
  INSTAGRAM_BASIC_SCOPE,
  'instagram_business_manage_messages',
  'instagram_business_manage_comments',
] as const;

export function hasInstagramBasicScope(grantedScopes: readonly string[], loginType?: string) {
  return grantedScopes.includes(loginType === 'UNIFIED' ? 'instagram_basic' : INSTAGRAM_BASIC_SCOPE);
}

export function hasInstagramMessagingScope(grantedScopes: readonly string[], loginType?: string) {
  return grantedScopes.includes(loginType === 'UNIFIED' ? 'instagram_manage_messages' : 'instagram_business_manage_messages');
}

export function hasInstagramCommentsScope(grantedScopes: readonly string[], loginType?: string) {
  return grantedScopes.includes(loginType === 'UNIFIED' ? 'instagram_manage_comments' : 'instagram_business_manage_comments');
}

export function hasAutomationScopes(grantedScopes: readonly string[], loginType?: string) {
  return hasInstagramBasicScope(grantedScopes, loginType) && hasInstagramMessagingScope(grantedScopes, loginType) && hasInstagramCommentsScope(grantedScopes, loginType);
}

export function instagramGraphRoot(loginType?: string) {
  if (loginType !== 'UNIFIED') return `https://graph.instagram.com/${instagramLoginConfig().version}`;
  const version = process.env.INSTAGRAM_UNIFIED_API_VERSION || 'v27.0';
  if (!/^v\d+\.0$/.test(version)) throw new Error('Invalid Unified API version');
  return `https://graph.facebook.com/${version}`;
}

export function instagramLoginConfig(portalOrigin = instagramPortalOrigin()) {
  const clientId = process.env.INSTAGRAM_OAUTH_CLIENT_ID;
  const clientSecret = process.env.INSTAGRAM_OAUTH_CLIENT_SECRET;
  const origin = requireInstagramPortalOrigin(portalOrigin);
  if (!clientId || !clientSecret || !/^[a-f0-9]{64}$/i.test(process.env.INSTAGRAM_TOKEN_ENCRYPTION_KEY || '')) throw new Error('Instagram login is not configured');
  const version = process.env.INSTAGRAM_OAUTH_API_VERSION || 'v21.0';
  if (!/^v\d+\.0$/.test(version)) throw new Error('Invalid API version');
  return { clientId, clientSecret, origin, redirectUri: `${origin}/api/instagram/callback`, version };
}

export function authorizationUrl(state: string, reviewPublishing = false, portalOrigin = instagramPortalOrigin()) {
  const scopes = reviewPublishing ? [INSTAGRAM_BASIC_SCOPE, INSTAGRAM_PUBLISH_SCOPE] : INSTAGRAM_AUTOMATION_SCOPES;
  return scopedAuthorizationUrl(state, scopes, portalOrigin);
}

export function smartBrewAuthorizationUrl(state: string) {
  return scopedAuthorizationUrl(state, [...INSTAGRAM_AUTOMATION_SCOPES, INSTAGRAM_PUBLISH_SCOPE]);
}

function scopedAuthorizationUrl(state: string, scopes: readonly string[], portalOrigin = instagramPortalOrigin()) {
  const config = instagramLoginConfig(portalOrigin);
  const url = new URL('https://www.instagram.com/oauth/authorize');
  url.search = new URLSearchParams({ client_id: config.clientId, redirect_uri: config.redirectUri, response_type: 'code', scope: scopes.join(','), state, enable_fb_login: '0', force_reauth: 'true' }).toString();
  return url.toString();
}

type InstagramLoginStage = 'short_token' | 'long_token' | 'refresh' | 'profile';
type InstagramLoginFailure = 'network' | 'http' | 'invalid_json' | 'provider_error' | 'invalid_response';

export class InstagramLoginError extends Error {
  constructor(
    readonly stage: InstagramLoginStage,
    readonly reason: InstagramLoginFailure,
    readonly httpStatus?: number,
    readonly providerCode?: number,
    readonly providerSubcode?: number,
  ) {
    super('Instagram request failed');
  }
}

function loginFailure(stage: InstagramLoginStage, reason: InstagramLoginFailure, httpStatus?: number, providerCode?: number, providerSubcode?: number): never {
  // Log only bounded classification fields. Provider bodies, URLs, Zod errors,
  // authorization codes and token values must never reach runtime logs.
  console.warn('[Instagram OAuth] request_failed', { stage, reason, httpStatus, providerCode, providerSubcode });
  throw new InstagramLoginError(stage, reason, httpStatus, providerCode, providerSubcode);
}

export function parseInstagramJson(raw: string): unknown {
  return JSON.parse(raw, (key: string, value: unknown, context?: { source?: string }) => {
    if (!['id', 'user_id', 'user', 'owner'].includes(key) || typeof value !== 'number') return value;
    // Some Meta responses serialize IDs as numbers. A 17-digit account or
    // app-scoped ID exceeds JS integer precision. Recover the original decimal
    // JSON token (Node 22+), never stringify an already-rounded value. Older
    // runtimes lack context.source; reject unsafe IDs via schema validation.
    if (context?.source && /^\d{1,32}$/.test(context.source)) return context.source;
    if (Number.isSafeInteger(value) && value >= 0) return String(value);
    return value;
  });
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function safeProviderCode(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100_000_000 ? value : undefined;
}

async function json(stage: InstagramLoginStage, url: string, init?: RequestInit) {
  let response: Response;
  try { response = await fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(15000), redirect: 'error' }); }
  catch { return loginFailure(stage, 'network'); }
  let data: unknown;
  try { data = parseInstagramJson(await response.text()); }
  catch { return loginFailure(stage, 'invalid_json', response.status); }
  const body = asRecord(data);
  const error = asRecord(body?.error);
  if (!response.ok || body?.error || body?.error_type) {
    return loginFailure(stage, response.ok ? 'provider_error' : 'http', response.status,
      safeProviderCode(error?.code ?? body?.code), safeProviderCode(error?.error_subcode));
  }
  return data;
}

function validateResponse<T>(stage: InstagramLoginStage, schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) return loginFailure(stage, 'invalid_response');
  return result.data;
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
const instagramId = z.string().regex(/^\d{1,32}$/);

export async function exchangeInstagramCode(code: string, portalOrigin = instagramPortalOrigin()) {
  const c = instagramLoginConfig(portalOrigin);
  const shortItem = z.object({
    access_token: z.string().min(1),
    user_id: instagramId.optional(),
    permissions: grantedPermissions,
  });
  const body = new FormData();
  body.set('client_id', c.clientId);
  body.set('client_secret', c.clientSecret);
  body.set('grant_type', 'authorization_code');
  body.set('redirect_uri', c.redirectUri);
  body.set('code', code);
  const shortPayload = await json('short_token', 'https://api.instagram.com/oauth/access_token', { method: 'POST', body });
  // Meta currently wraps the response in data[]. Keep the former flat shape
  // compatible while existing deployments transition.
  const short = validateResponse('short_token', z.union([
    z.object({ data: z.array(shortItem).length(1) }).transform(value => value.data[0]),
    shortItem,
  ]), shortPayload);
  const url = new URL('https://graph.instagram.com/access_token');
  url.search = new URLSearchParams({ grant_type: 'ig_exchange_token', client_secret: c.clientSecret, access_token: short.access_token }).toString();
  const long = validateResponse('long_token', longLivedToken, await json('long_token', url.toString()));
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
  const refreshed = validateResponse('refresh', longLivedToken, await json('refresh', url.toString()));
  return { token: refreshed.access_token, expiresAt: new Date(Date.now() + refreshed.expires_in * 1000) };
}

export async function instagramProfile(token: string) {
  const { version } = instagramLoginConfig();
  const data = await json('profile', `https://graph.instagram.com/${version}/me?fields=id,user_id,username`, { headers: { Authorization: `Bearer ${token}` } });
  const profile = z.object({
    id: instagramId,
    user_id: instagramId,
    username: z.string().min(1).max(100),
  });
  return validateResponse('profile', z.union([
    z.object({ data: z.array(profile).length(1) }).transform(value => value.data[0]),
    profile,
  ]), data);
}
