import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { authorizationUrl, exchangeInstagramCode, hasAutomationScopes, instagramProfile, refreshInstagramAccessToken, smartBrewAuthorizationUrl } from './instagram-login';
beforeEach(() => {
  vi.stubEnv('INSTAGRAM_OAUTH_CLIENT_ID', '123');
  vi.stubEnv('INSTAGRAM_OAUTH_CLIENT_SECRET', 'private-secret');
  vi.stubEnv('INSTAGRAM_PORTAL_ORIGIN', 'https://www.smartbrew.tech');
  vi.stubEnv('INSTAGRAM_FLOW_ORIGIN', '');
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

it('uses the registered Flow callback for the customer authorization and code exchange while preserving the admin callback', async () => {
  const flowOrigin = 'https://flow.smartbrew.tech';
  const redirectUri = `${flowOrigin}/api/instagram/callback`;
  expect(() => authorizationUrl('nonce', false, flowOrigin)).toThrow('Invalid portal origin');
  vi.stubEnv('INSTAGRAM_FLOW_ORIGIN', flowOrigin);
  const url = new URL(authorizationUrl('nonce', false, flowOrigin));
  expect(url.searchParams.get('redirect_uri')).toBe(redirectUri);
  expect(new URL(smartBrewAuthorizationUrl('sb-nonce')).searchParams.get('redirect_uri')).toBe('https://www.smartbrew.tech/api/instagram/callback');
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({ access_token: 'short', user_id: '123' }))
    .mockResolvedValueOnce(Response.json({ access_token: 'long', expires_in: 5184000 }));
  vi.stubGlobal('fetch', fetchMock);
  await exchangeInstagramCode('code', flowOrigin);
  expect(fetchMock.mock.calls[0][1].body.get('redirect_uri')).toBe(redirectUri);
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
  expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'POST', body: expect.any(FormData) });
  expect(Object.fromEntries(fetchMock.mock.calls[0][1].body.entries())).toEqual({ client_id: '123', client_secret: 'private-secret', grant_type: 'authorization_code', redirect_uri: 'https://www.smartbrew.tech/api/instagram/callback', code: 'code' });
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

it('preserves the original digits of unquoted 17-digit Instagram IDs', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response('{"access_token":"short","user_id":17841401234567891,"permissions":["instagram_business_basic","instagram_business_manage_messages","instagram_business_manage_comments","instagram_business_content_publish"]}'))
    .mockResolvedValueOnce(Response.json({ access_token: 'long', expires_in: 5184000 }))
    .mockResolvedValueOnce(new Response('{"data":[{"id":17841401234567891,"user_id":17841437788327755,"username":"testbusiness"}]}'));
  vi.stubGlobal('fetch', fetchMock);
  const result = await exchangeInstagramCode('code');
  expect(result.subjectId).toBe('17841401234567891');
  expect(result.grantedScopes).toContain('instagram_business_content_publish');
  expect(await instagramProfile('long')).toEqual({ id: '17841401234567891', user_id: '17841437788327755', username: 'testbusiness' });
});

it('accepts a safe integer ID and fails closed for an unsafe numeric ID without recoverable decimal digits', async () => {
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(Response.json({ id: 123, user_id: 456, username: 'testbusiness' }))
    .mockResolvedValueOnce(new Response('{"id":123,"user_id":1.7841437788327755e16,"username":"testbusiness"}')));
  expect(await instagramProfile('token')).toEqual({ id: '123', user_id: '456', username: 'testbusiness' });
  await expect(instagramProfile('token')).rejects.toMatchObject({ stage: 'profile', reason: 'invalid_response' });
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
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ error: { message: 'SECRET', code: 190, error_subcode: 463, fbtrace_id: 'SECRET_TRACE' } }, { status: 401 })));
    await expect(instagramProfile('token')).rejects.toMatchObject({ message: 'Instagram request failed', stage: 'profile', reason: 'http', httpStatus: 401, providerCode: 190, providerSubcode: 463 });
    expect(warn).toHaveBeenCalledExactlyOnceWith('[Instagram OAuth] request_failed', { stage: 'profile', reason: 'http', httpStatus: 401, providerCode: 190, providerSubcode: 463 });
  } finally { warn.mockRestore(); }
});

it('distinguishes a malformed short token response from a long token exchange failure', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(Response.json({ data: [{ access_token: 'SECRET', user_id: 'not-a-numeric-id' }] }))
      .mockResolvedValueOnce(Response.json({ access_token: 'SHORT_SECRET', user_id: '123' }))
      .mockResolvedValueOnce(Response.json({ error_type: 'OAuthException', code: 400, error_message: 'SECRET' }, { status: 400 })));
    await expect(exchangeInstagramCode('code')).rejects.toMatchObject({ stage: 'short_token', reason: 'invalid_response' });
    await expect(exchangeInstagramCode('code')).rejects.toMatchObject({ stage: 'long_token', reason: 'http', httpStatus: 400, providerCode: 400 });
    expect(JSON.stringify(warn.mock.calls)).not.toContain('SECRET');
  } finally { warn.mockRestore(); }
});
