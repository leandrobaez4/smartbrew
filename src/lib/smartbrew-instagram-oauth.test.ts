import { beforeEach, afterEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  admin: vi.fn(), cookieGet: vi.fn(), cookieSet: vi.fn(),
  create: vi.fn(), find: vi.fn(), consume: vi.fn(), transaction: vi.fn(),
  exchange: vi.fn(), profile: vi.fn(), save: vi.fn(), authorizationUrl: vi.fn(),
}));

vi.mock('next/headers', () => ({ cookies: async () => ({ get: m.cookieGet, set: m.cookieSet }) }));
vi.mock('@/lib/admin-api', () => ({ hasAdminApiSession: m.admin }));
vi.mock('@/lib/portal', () => ({ portalDb: {
  smartBrewInstagramOAuthState: { findUnique: m.find, deleteMany: m.consume },
  $transaction: m.transaction,
} }));
vi.mock('@/lib/portal-crypto', () => ({ randomSecret: () => 'a'.repeat(64), hashSecret: (value: string) => `hash:${value}` }));
vi.mock('@/lib/smartbrew-instagram-credential', () => ({ saveSmartBrewInstagramCredential: m.save }));
vi.mock('@/lib/instagram-login', async () => ({
  ...await vi.importActual<typeof import('./instagram-login')>('./instagram-login'),
  exchangeInstagramCode: m.exchange,
  instagramProfile: m.profile,
  smartBrewAuthorizationUrl: m.authorizationUrl,
}));

import { beginSmartBrewInstagramAuthorization, completeSmartBrewInstagramAuthorization, SMARTBREW_OAUTH_STATE_COOKIE } from './smartbrew-instagram-oauth';

const state = `sb-${'a'.repeat(64)}`;
const adminSession = 'admin-session-token';
const createdAt = new Date('2026-12-21T15:00:00Z');
const expiresAt = new Date('2026-12-21T15:10:00Z');
const tokenExpiresAt = new Date('2027-02-19T15:00:00Z');
const grantedScopes = ['instagram_business_basic', 'instagram_business_manage_messages', 'instagram_business_manage_comments', 'instagram_business_content_publish'];

function callbackParams(overrides: Record<string, string> = {}) {
  return new URLSearchParams({ state, code: 'oauth-code', ...overrides });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('INSTAGRAM_ACCOUNT_ID', '222');
  vi.useFakeTimers();
  vi.setSystemTime(createdAt);
  m.admin.mockResolvedValue(true);
  m.cookieGet.mockImplementation((name: string) => name === 'session' ? { value: adminSession } : name === SMARTBREW_OAUTH_STATE_COOKIE ? { value: state } : undefined);
  m.authorizationUrl.mockReturnValue('https://www.instagram.com/oauth/authorize');
  m.transaction.mockImplementation(callback => callback({ smartBrewInstagramOAuthState: { create: m.create, deleteMany: m.consume } }));
  m.find.mockResolvedValue({ stateHash: `hash:${state}`, sessionHash: `hash:${adminSession}`, createdAt, expiresAt });
  m.consume.mockResolvedValue({ count: 1 });
  m.exchange.mockResolvedValue({ token: 'long-token', expiresAt: tokenExpiresAt, subjectId: '111', grantedScopes });
  m.profile.mockResolvedValue({ id: '111', user_id: '222', username: 'smartbrewmrl' });
});

afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

it('requires an administrator before initiating OAuth', async () => {
  m.admin.mockResolvedValue(false);
  await expect(beginSmartBrewInstagramAuthorization()).rejects.toThrow('Unauthorized');
  expect(m.create).not.toHaveBeenCalled();
  expect(m.cookieSet).not.toHaveBeenCalled();
});

it('stores a hashed expiring state tied to the exact admin session and sets a callback cookie', async () => {
  await expect(beginSmartBrewInstagramAuthorization()).resolves.toContain('instagram.com/oauth/authorize');
  expect(m.authorizationUrl).toHaveBeenCalledWith(state);
  expect(m.create).toHaveBeenCalledWith({ data: { stateHash: `hash:${state}`, sessionHash: `hash:${adminSession}`, createdAt, expiresAt } });
  expect(m.cookieSet).toHaveBeenCalledWith(SMARTBREW_OAUTH_STATE_COOKIE, state, expect.objectContaining({ httpOnly: true, sameSite: 'lax', path: '/api/instagram/callback', maxAge: 600 }));
});

it('rejects callbacks from a nonadministrator even with a valid state', async () => {
  m.admin.mockResolvedValue(false);
  await expect(completeSmartBrewInstagramAuthorization(callbackParams())).resolves.toBe('invalid_state');
  expect(m.find).not.toHaveBeenCalled();
  expect(m.exchange).not.toHaveBeenCalled();
});

it('rejects a state that does not match the callback cookie', async () => {
  await expect(completeSmartBrewInstagramAuthorization(callbackParams({ state: `sb-${'b'.repeat(64)}` }))).resolves.toBe('invalid_state');
  expect(m.consume).not.toHaveBeenCalled();
  expect(m.exchange).not.toHaveBeenCalled();
});

it('rejects an OAuth attempt belonging to a different admin login session', async () => {
  m.find.mockResolvedValue({ sessionHash: 'hash:other-session', createdAt, expiresAt });
  await expect(completeSmartBrewInstagramAuthorization(callbackParams())).resolves.toBe('invalid_state');
  expect(m.consume).not.toHaveBeenCalled();
  expect(m.exchange).not.toHaveBeenCalled();
});

it('fails closed for a consumed or expired attempt', async () => {
  m.consume.mockResolvedValue({ count: 0 });
  await expect(completeSmartBrewInstagramAuthorization(callbackParams())).resolves.toBe('invalid_state');
  expect(m.consume).toHaveBeenCalledWith({ where: { stateHash: `hash:${state}`, sessionHash: `hash:${adminSession}`, expiresAt: { gt: createdAt } } });
  expect(m.exchange).not.toHaveBeenCalled();
});

it('consumes state before exchanging the code and stores the precise account authorization', async () => {
  await expect(completeSmartBrewInstagramAuthorization(callbackParams())).resolves.toBe('connected');
  expect(m.consume.mock.invocationCallOrder[0]).toBeLessThan(m.exchange.mock.invocationCallOrder[0]);
  expect(m.save).toHaveBeenCalledExactlyOnceWith({ token: 'long-token', expiresAt: tokenExpiresAt, subjectId: '111', authorizedAt: createdAt });
  expect(m.cookieSet).toHaveBeenCalledWith(SMARTBREW_OAUTH_STATE_COOKIE, '', expect.objectContaining({ maxAge: 0 }));
  expect(m.admin).toHaveBeenCalledTimes(2);
});

it('rejects a different account even if the username looks right', async () => {
  m.profile.mockResolvedValue({ id: '111', user_id: '333', username: 'smartbrewmrl' });
  await expect(completeSmartBrewInstagramAuthorization(callbackParams())).resolves.toBe('wrong_account');
  expect(m.save).not.toHaveBeenCalled();
});

it('rejects a different professional account even when the app-scoped ID equals the configured ID', async () => {
  m.exchange.mockResolvedValue({ token: 'long-token', expiresAt: tokenExpiresAt, subjectId: '222', grantedScopes });
  m.profile.mockResolvedValue({ id: '222', user_id: '333', username: 'smartbrewmrl' });
  await expect(completeSmartBrewInstagramAuthorization(callbackParams())).resolves.toBe('wrong_account');
  expect(m.save).not.toHaveBeenCalled();
});

it('rejects a subject mismatch between the token and the profile', async () => {
  m.profile.mockResolvedValue({ id: '333', user_id: '222', username: 'smartbrewmrl' });
  await expect(completeSmartBrewInstagramAuthorization(callbackParams())).resolves.toBe('failed');
  expect(m.save).not.toHaveBeenCalled();
});

it.each(grantedScopes)('does not replace the account credential when Meta omits %s', async scope => {
  m.exchange.mockResolvedValue({ token: 'long-token', expiresAt: tokenExpiresAt, subjectId: '111', grantedScopes: grantedScopes.filter(value => value !== scope) });
  await expect(completeSmartBrewInstagramAuthorization(callbackParams())).resolves.toBe('permissions');
  expect(m.save).not.toHaveBeenCalled();
});

it('checks admin authorization again after the provider calls', async () => {
  m.admin.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await expect(completeSmartBrewInstagramAuthorization(callbackParams())).resolves.toBe('invalid_state');
  expect(m.save).not.toHaveBeenCalled();
});
