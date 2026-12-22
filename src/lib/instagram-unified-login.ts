import { z } from 'zod';
import { instagramPortalOrigin, requireInstagramPortalOrigin } from './instagram-portal-origin';

export const UNIFIED_INSTAGRAM_AUTOMATION_SCOPES = ['instagram_basic', 'instagram_manage_messages', 'instagram_manage_comments'] as const;
export const UNIFIED_NONEXPIRING_DATE = new Date('9999-12-31T23:59:59.999Z');
const numericId = z.string().regex(/^\d{1,32}$/);
const opaqueToken = z.string().min(1);
const username = z.string().min(1).max(100);
const profileSchema = z.object({ id: numericId, username });

export class InstagramUnifiedLoginError extends Error {
  constructor(readonly reason: 'configuration' | 'request' | 'invalid_token' | 'insufficient_permissions' | 'multiple_accounts' | 'no_account' | 'subject_mismatch') { super('Instagram Unified Login failed'); }
}

export function instagramUnifiedConfig(portalOrigin = instagramPortalOrigin()) {
  const appId = process.env.INSTAGRAM_UNIFIED_APP_ID ?? '';
  const appSecret = process.env.INSTAGRAM_UNIFIED_APP_SECRET ?? '';
  const configId = process.env.INSTAGRAM_UNIFIED_CONFIG_ID ?? '';
  const version = process.env.INSTAGRAM_UNIFIED_API_VERSION || 'v27.0';
  const origin = requireInstagramPortalOrigin(portalOrigin);
  if (!numericId.safeParse(appId).success || !numericId.safeParse(configId).success || !appSecret || appSecret.length > 512 || !/^v\d+\.0$/.test(version) || !/^[a-f0-9]{64}$/i.test(process.env.INSTAGRAM_TOKEN_ENCRYPTION_KEY ?? '')) throw new InstagramUnifiedLoginError('configuration');
  return { appId, appSecret, configId, version, origin, redirectUri: `${origin}/api/instagram/unified/callback` };
}

export function unifiedAuthorizationUrl(state: string, portalOrigin = instagramPortalOrigin()) {
  const config = instagramUnifiedConfig(portalOrigin);
  if (!/^ul-[a-f0-9]{64}$/.test(state)) throw new InstagramUnifiedLoginError('configuration');
  const url = new URL('https://www.facebook.com/dialog/oauth');
  url.search = new URLSearchParams({ client_id: config.appId, config_id: config.configId, display: 'popup', override_default_response_type: 'true', redirect_uri: config.redirectUri, response_type: 'code', state, prompt: 'login' }).toString();
  return url.href;
}

type Config = ReturnType<typeof instagramUnifiedConfig>;

// Meta's OAuth and debug endpoints accept credentials in query parameters.
// Keep those requests server-only and never log URL, response bodies or errors.
async function requestJson(config: Config, path: string, params: URLSearchParams, bearer?: string): Promise<unknown> {
  try {
    const url = new URL(`https://graph.facebook.com/${config.version}/${path}`);
    url.search = params.toString();
    const response = await fetch(url, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(12_000), headers: bearer ? { Authorization: `Bearer ${bearer}` } : {} });
    const value = await response.json();
    if (!response.ok || !value || typeof value !== 'object' || value.error) throw new Error();
    return value;
  } catch { throw new InstagramUnifiedLoginError('request'); }
}

const debugSchema = z.object({ data: z.object({
  app_id: numericId,
  is_valid: z.literal(true),
  user_id: numericId,
  expires_at: z.number().int().nonnegative(),
  data_access_expires_at: z.number().int().nonnegative().optional(),
  scopes: z.array(z.string().max(100)).max(200),
  type: z.string().optional(),
}) });

export async function inspectUnifiedToken(token: string, portalOrigin = instagramPortalOrigin()) {
  const c = instagramUnifiedConfig(portalOrigin);
  if (!opaqueToken.safeParse(token).success) throw new InstagramUnifiedLoginError('invalid_token');
  const parsed = debugSchema.safeParse(await requestJson(c, 'debug_token', new URLSearchParams({ input_token: token }), `${c.appId}|${c.appSecret}`));
  if (!parsed.success || parsed.data.data.app_id !== c.appId) throw new InstagramUnifiedLoginError('invalid_token');
  const data = parsed.data.data;
  // Debug reports explicit zero for unexpired-until-revoked system-user grants.
  // If a finite data-access deadline is reported, honor the earlier deadline.
  const deadlines = [data.expires_at, data.data_access_expires_at].filter((value): value is number => typeof value === 'number' && value > 0);
  const expiresAt = deadlines.length ? new Date(Math.min(...deadlines) * 1000) : new Date(UNIFIED_NONEXPIRING_DATE);
  if (!Number.isFinite(expiresAt.getTime()) || expiresAt <= new Date() || expiresAt > UNIFIED_NONEXPIRING_DATE) throw new InstagramUnifiedLoginError('invalid_token');
  const grantedScopes = [...new Set(data.scopes)];
  if (!UNIFIED_INSTAGRAM_AUTOMATION_SCOPES.every(scope => grantedScopes.includes(scope))) throw new InstagramUnifiedLoginError('insufficient_permissions');
  return { subjectId: data.user_id, grantedScopes, expiresAt };
}

export async function unifiedInstagramProfile(token: string, instagramId: string, portalOrigin = instagramPortalOrigin()) {
  const c = instagramUnifiedConfig(portalOrigin);
  if (!numericId.safeParse(instagramId).success || !opaqueToken.safeParse(token).success) throw new InstagramUnifiedLoginError('invalid_token');
  const parsed = profileSchema.safeParse(await requestJson(c, instagramId, new URLSearchParams({ fields: 'id,username' }), token));
  if (!parsed.success || parsed.data.id !== instagramId) throw new InstagramUnifiedLoginError('subject_mismatch');
  return { ...parsed.data, user_id: parsed.data.id };
}

export async function exchangeUnifiedInstagramCode(code: string, portalOrigin = instagramPortalOrigin()) {
  const c = instagramUnifiedConfig(portalOrigin);
  if (!opaqueToken.safeParse(code).success || code.length > 4096) throw new InstagramUnifiedLoginError('invalid_token');
  const exchanged = z.object({ access_token: opaqueToken }).safeParse(await requestJson(c, 'oauth/access_token', new URLSearchParams({ client_id: c.appId, client_secret: c.appSecret, redirect_uri: c.redirectUri, code })));
  if (!exchanged.success) throw new InstagramUnifiedLoginError('invalid_token');
  const token = exchanged.data.access_token;
  const [debug, me, assigned] = await Promise.all([
    inspectUnifiedToken(token, portalOrigin),
    requestJson(c, 'me', new URLSearchParams({ fields: 'id,client_business_id' }), token),
    requestJson(c, 'me/assigned_instagram_accounts', new URLSearchParams({ fields: 'id,username', limit: '2' }), token),
  ]);
  const business = z.object({ id: numericId, client_business_id: numericId }).safeParse(me);
  if (!business.success || business.data.id !== debug.subjectId) throw new InstagramUnifiedLoginError('subject_mismatch');
  const accounts = z.object({ data: z.array(profileSchema), paging: z.object({ next: z.string().optional() }).optional() }).safeParse(assigned);
  if (!accounts.success) throw new InstagramUnifiedLoginError('request');
  if (accounts.data.data.length > 1 || accounts.data.paging?.next) throw new InstagramUnifiedLoginError('multiple_accounts');
  if (!accounts.data.data.length) throw new InstagramUnifiedLoginError('no_account');
  const account = accounts.data.data[0];
  const verified = await unifiedInstagramProfile(token, account.id, portalOrigin);
  return { ...debug, token, instagramId: verified.id, username: verified.username, clientBusinessId: business.data.client_business_id, loginConfigId: c.configId };
}
