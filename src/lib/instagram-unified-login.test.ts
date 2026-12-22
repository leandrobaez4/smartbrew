import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { exchangeUnifiedInstagramCode, inspectUnifiedToken, instagramUnifiedConfig, unifiedAuthorizationUrl, unifiedInstagramProfile, UNIFIED_NONEXPIRING_DATE } from './instagram-unified-login';

const fetchMock = vi.fn();
const scopes = ['instagram_basic', 'instagram_manage_messages', 'instagram_manage_comments'];
const debug = (patch = {}) => ({ data: { app_id: '123', user_id: '456', expires_at: 0, is_valid: true, scopes, ...patch } });
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('INSTAGRAM_UNIFIED_APP_ID', '123'); vi.stubEnv('INSTAGRAM_UNIFIED_APP_SECRET', 'dummy-app-secret'); vi.stubEnv('INSTAGRAM_UNIFIED_CONFIG_ID', '789');
  vi.stubEnv('INSTAGRAM_UNIFIED_API_VERSION', 'v27.0'); vi.stubEnv('INSTAGRAM_TOKEN_ENCRYPTION_KEY', 'a'.repeat(64));
  vi.stubEnv('INSTAGRAM_FLOW_ORIGIN', 'https://flow.smartbrew.tech'); vi.stubEnv('INSTAGRAM_PORTAL_ORIGIN', 'https://www.smartbrew.tech');
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('creates a configuration-bound login URL for the correct trusted origin without a client secret', () => {
  const state = `ul-${'a'.repeat(64)}`;
  const url = new URL(unifiedAuthorizationUrl(state, 'https://flow.smartbrew.tech'));
  expect(url.origin).toBe('https://www.facebook.com');
  expect(url.pathname).toBe('/dialog/oauth');
  expect(url.searchParams.get('client_id')).toBe('123');
  expect(url.searchParams.get('config_id')).toBe('789');
  expect(url.searchParams.get('redirect_uri')).toBe('https://flow.smartbrew.tech/api/instagram/unified/callback');
  expect(url.searchParams.get('state')).toBe(state);
  expect(url.searchParams.get('response_type')).toBe('code');
  expect(url.searchParams.get('display')).toBe('popup');
  expect(url.searchParams.get('prompt')).toBe('login');
  expect(url.href).not.toContain('dummy-app-secret');
  expect(() => instagramUnifiedConfig('https://not-smartbrew.test')).toThrow();
  expect(() => unifiedAuthorizationUrl('invalid')).toThrow();
});

it('uses the Meta app secret and verified business/system-user identity to obtain exactly one assigned professional account', async () => {
  fetchMock.mockImplementation(async (url: URL) => {
    if (url.pathname.endsWith('/oauth/access_token')) return Response.json({ access_token: 'token' });
    if (url.pathname.endsWith('/debug_token')) return Response.json(debug());
    if (url.pathname.endsWith('/me')) return Response.json({ id: '456', client_business_id: '678' });
    if (url.pathname.endsWith('/assigned_instagram_accounts')) return Response.json({ data: [{ id: '987', username: 'fixture' }], paging: { cursors: { before: 'cursor' } } });
    if (url.pathname.endsWith('/987')) return Response.json({ id: '987', username: 'verified' });
    return Response.json({ error: {} }, { status: 400 });
  });
  await expect(exchangeUnifiedInstagramCode('code', 'https://flow.smartbrew.tech')).resolves.toEqual({ token: 'token', instagramId: '987', username: 'verified', subjectId: '456', clientBusinessId: '678', loginConfigId: '789', grantedScopes: scopes, expiresAt: UNIFIED_NONEXPIRING_DATE });
  expect(fetchMock.mock.calls.every(([url, init]) => url.origin === 'https://graph.facebook.com' && init.cache === 'no-store' && init.redirect === 'error')).toBe(true);
  const [exchangeUrl] = fetchMock.mock.calls[0];
  expect(exchangeUrl.searchParams.get('redirect_uri')).toBe('https://flow.smartbrew.tech/api/instagram/unified/callback');
  expect(exchangeUrl.searchParams.get('client_secret')).toBe('dummy-app-secret');
  const debugCall = fetchMock.mock.calls.find(([url]) => url.pathname.endsWith('/debug_token'));
  expect(debugCall?.[1].headers.Authorization).toBe('Bearer 123|dummy-app-secret');
  const profileCall = fetchMock.mock.calls.find(([url]) => url.pathname.endsWith('/987'));
  expect(profileCall?.[1].headers.Authorization).toBe('Bearer token');
});

it('rejects invalid or foreign token, missing scopes, missing expiry, and honors a finite data access deadline', async () => {
  const now = Math.floor(Date.now() / 1000);
  for (const patch of [{ app_id: '999' }, { is_valid: false }, { expires_at: undefined }, { expires_at: now - 10 }]) {
    fetchMock.mockResolvedValueOnce(Response.json(debug(patch)));
    await expect(inspectUnifiedToken('token')).rejects.toMatchObject({ reason: 'invalid_token' });
  }
  fetchMock.mockResolvedValueOnce(Response.json(debug({ scopes: ['instagram_basic'] })));
  await expect(inspectUnifiedToken('token')).rejects.toMatchObject({ reason: 'insufficient_permissions' });
  fetchMock.mockResolvedValueOnce(Response.json(debug({ expires_at: now + 3600, data_access_expires_at: now + 60 })));
  expect((await inspectUnifiedToken('token')).expiresAt.getTime()).toBe((now + 60) * 1000);
});

it.each([
  [{ data: [{ id: '987', username: 'a' }, { id: '988', username: 'b' }] }, 'multiple_accounts'],
  [{ data: [{ id: '987', username: 'a' }], paging: { next: 'https://graph.facebook.com/hidden' } }, 'multiple_accounts'],
  [{ data: [] }, 'no_account'],
])('does not choose an account implicitly from ambiguous or empty response', async (assigned, reason) => {
  fetchMock.mockImplementation(async (url: URL) => Response.json(url.pathname.endsWith('/oauth/access_token') ? { access_token: 'token' } : url.pathname.endsWith('/debug_token') ? debug() : url.pathname.endsWith('/me') ? { id: '456', client_business_id: '678' } : assigned));
  await expect(exchangeUnifiedInstagramCode('code')).rejects.toMatchObject({ reason });
  expect(fetchMock).toHaveBeenCalledTimes(4);
});

it('requires the actual profile identity and system-user subject to match', async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ id: '999', username: 'wrong' }));
  await expect(unifiedInstagramProfile('token', '987')).rejects.toMatchObject({ reason: 'subject_mismatch' });
  fetchMock.mockImplementation(async (url: URL) => Response.json(url.pathname.endsWith('/oauth/access_token') ? { access_token: 'token' } : url.pathname.endsWith('/debug_token') ? debug() : url.pathname.endsWith('/me') ? { id: '999', client_business_id: '678' } : { data: [{ id: '987', username: 'fixture' }] }));
  await expect(exchangeUnifiedInstagramCode('code')).rejects.toMatchObject({ reason: 'subject_mismatch' });
});
