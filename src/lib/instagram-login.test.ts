import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { authorizationUrl, exchangeInstagramCode, hasAutomationScopes, instagramProfile, refreshInstagramAccessToken, smartBrewAuthorizationUrl } from './instagram-login';
beforeEach(() => {
  vi.stubEnv('INSTAGRAM_OAUTH_CLIENT_ID', '123');
  vi.stubEnv('INSTAGRAM_OAUTH_CLIENT_SECRET', 'private-secret');
  vi.stubEnv('INSTAGRAM_PORTAL_ORIGIN', 'https://www.smartbrew.tech');
  vi.stubEnv('INSTAGRAM_TOKEN_ENCRYPTION_KEY', 'b'.repeat(64));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
it('requests the three automation permissions and uses a fixed redirect without a client secret', () => {
  const url = new URL(authorizationUrl('nonce'));
  expect(url.origin).toBe('https://www.instagram.com');
  expect(url.searchParams.get('scope')).toBe('instagram_business_basic,instagram_business_manage_messages,instagram_business_manage_comments');
  expect(url.searchParams.get('state')).toBe('nonce');
  expect(url.searchParams.get('redirect_uri')).toBe('https://www.smartbrew.tech/api/instagram/callback');
  expect(url.searchParams.get('force_reauth')).toBe('true');
  expect(url.searchParams.has('force_authentication')).toBe(false);
  expect(url.toString()).not.toContain('private-secret');
});
it('requests publishing only when explicitly enabled for the review portal', () => {
  const url = new URL(authorizationUrl('nonce', true));
  expect(url.searchParams.get('scope')).toBe('instagram_business_basic,instagram_business_content_publish');
  expect(url.toString()).not.toContain('private-secret');
});

it('requests all four permissions for the existing SmartBrew account using the registered callback', () => {
  const url = new URL(smartBrewAuthorizationUrl('sb-nonce'));
  expect(url.searchParams.get('scope')).toBe('instagram_business_basic,instagram_business_manage_messages,instagram_business_manage_comments,instagram_business_content_publish');
  expect(url.searchParams.get('redirect_uri')).toBe('https://www.smartbrew.tech/api/instagram/callback');
  expect(url.searchParams.get('state')).toBe('sb-nonce');
  expect(url.toString()).not.toContain('private-secret');
});
it('exchanges code server-side and gets profile from Instagram, never Facebook', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({ data: [{ access_token: 'short', user_id: '123', permissions: 'instagram_business_basic,instagram_business_manage_messages,instagram_business_manage_comments,unrecognized_scope' }] }))
    .mockResolvedValueOnce(Response.json({ access_token: 'long', expires_in: 5184000 }))
    .mockResolvedValueOnce(Response.json({ data: [{ id: '123', user_id: '12345', username: 'testbusiness' }] }));
  vi.stubGlobal('fetch', fetchMock);
  const result = await exchangeInstagramCode('code');
  expect(result.token).toBe('long');
  expect(result.subjectId).toBe('123');
  expect(result.grantedScopes).toEqual(['instagram_business_basic', 'instagram_business_manage_messages', 'instagram_business_manage_comments']);
  expect(hasAutomationScopes(result.grantedScopes)).toBe(true);
  expect(await instagramProfile(result.token)).toEqual({ id: '123', user_id: '12345', username: 'testbusiness' });
  expect(fetchMock.mock.calls[0][0]).toBe('https://api.instagram.com/oauth/access_token');
  expect(fetchMock.mock.calls[2][0]).toContain('https://graph.instagram.com/');
});

it('keeps the former flat token and profile response shapes compatible', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({ access_token: 'short' }))
    .mockResolvedValueOnce(Response.json({ access_token: 'long', expires_in: 5184000 }))
    .mockResolvedValueOnce(Response.json({ id: '123', user_id: '12345', username: 'testbusiness' }));
  vi.stubGlobal('fetch', fetchMock);
  const result = await exchangeInstagramCode('code');
  expect(result.subjectId).toBeNull();
  expect(result.grantedScopes).toEqual([]);
  expect(hasAutomationScopes(result.grantedScopes)).toBe(false);
  expect((await instagramProfile('long')).id).toBe('123');
});

it('accepts only the scopes actually granted in the token response', async () => {
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(Response.json({ access_token: 'short', user_id: '123', permissions: ['instagram_business_basic', 'instagram_business_manage_messages'] }))
    .mockResolvedValueOnce(Response.json({ access_token: 'long', expires_in: 5184000 })));
  const result = await exchangeInstagramCode('code');
  expect(result.grantedScopes).toEqual(['instagram_business_basic', 'instagram_business_manage_messages']);
  expect(hasAutomationScopes(result.grantedScopes)).toBe(false);
});

it('refreshes the long-lived token using the Instagram refresh endpoint', async () => {
  const mock = vi.fn().mockResolvedValue(Response.json({ access_token: 'updated-token', expires_in: 5184000 }));
  vi.stubGlobal('fetch', mock);
  const result = await refreshInstagramAccessToken('old-token');
  const url = new URL(mock.mock.calls[0][0]);
  expect(url.origin + url.pathname).toBe('https://graph.instagram.com/refresh_access_token');
  expect(url.searchParams.get('grant_type')).toBe('ig_refresh_token');
  expect(url.searchParams.get('access_token')).toBe('old-token');
  expect(result.token).toBe('updated-token');
  expect(result.expiresAt.getTime()).toBeGreaterThan(Date.now() + 50 * 86400000);
});
it('does not expose provider errors or secrets', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ error: { message: 'SECRET' } }, { status: 401 })));
  await expect(instagramProfile('token')).rejects.toThrow('Instagram request failed');
});
