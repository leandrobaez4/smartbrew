import { NextRequest } from 'next/server';
import { beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ session: vi.fn(), personal: vi.fn(), consume: vi.fn(), find: vi.fn(), transaction: vi.fn(), member: vi.fn(), complete: vi.fn(), current: vi.fn(), upsert: vi.fn(), guard: vi.fn(), exchange: vi.fn(), subscribe: vi.fn() }));
vi.mock('@/lib/portal', () => ({ portalSession: m.session, portalDb: { portalSession: { updateMany: m.consume }, instagramConnection: { findUnique: m.find }, $transaction: m.transaction } }));
vi.mock('@/lib/flow-workspace', () => ({ personalFlowWorkspace: m.personal }));
vi.mock('@/lib/portal-crypto', () => ({ hashSecret: (state: string) => `hash:${state}`, randomSecret: () => 'pending', sealToken: () => 'sealed' }));
vi.mock('@/lib/instagram-login', () => ({ INSTAGRAM_OAUTH_STATE_TTL_MS: 600000 }));
vi.mock('@/lib/instagram-portal-origin', () => ({ instagramPortalOriginForHost: (host: string) => host === 'flow.smartbrew.tech' ? 'https://flow.smartbrew.tech' : null }));
vi.mock('@/lib/instagram-signed-request', () => ({ instagramSubjectHash: (id: string) => `subject:${id}` }));
vi.mock('@/lib/instagram-authorization-guard', () => ({ guardInstagramOAuthCompletion: m.guard, InstagramAuthorizationRevokedError: class extends Error {} }));
vi.mock('@/lib/instagram-unified-login', () => ({ instagramUnifiedConfig: vi.fn(), exchangeUnifiedInstagramCode: m.exchange, InstagramUnifiedLoginError: class extends Error { constructor(readonly reason: string) { super('Unified failed'); } } }));
vi.mock('@/lib/instagram-messaging-api', () => ({ subscribeInstagramAutomation: m.subscribe }));
import { InstagramUnifiedLoginError } from '@/lib/instagram-unified-login';
import { GET } from './route';

const state = `ul-${'a'.repeat(64)}`;
const grantedScopes = ['instagram_basic', 'instagram_manage_messages', 'instagram_manage_comments'];
const token = { token: 'private-token', instagramId: '222', username: 'demo', subjectId: '111', clientBusinessId: '333', loginConfigId: '444', grantedScopes, expiresAt: new Date('9999-12-31T23:59:59.999Z') };
const original = { instagramId: '222', authorizedAt: new Date(Date.now() - 500_000), unifiedSubjectIdHash: null, clientBusinessId: null, metaSubjectIdHash: 'prior-legacy-hash', loginType: 'INSTAGRAM', legacyAuthorizationEndedAt: null };
const request = (query = `state=${state}&code=oauth-code`, host = 'flow.smartbrew.tech') => new NextRequest(`https://${host}/api/instagram/unified/callback?${query}`);
beforeEach(() => {
  vi.resetAllMocks();
  m.session.mockResolvedValue({ tokenHash: 'session', memberId: 'owner', oauthExpiresAt: new Date(Date.now() + 300_000), member: { reviewExpiresAt: null } });
  m.personal.mockResolvedValue(true); m.consume.mockResolvedValue({ count: 1 }); m.member.mockResolvedValue({ count: 1 }); m.complete.mockResolvedValue({ count: 1 });
  m.find.mockResolvedValue(null); m.current.mockResolvedValue(null); m.exchange.mockResolvedValue(token);
  m.transaction.mockImplementation(async fn => fn({ portalMember: { updateMany: m.member }, portalSession: { updateMany: m.complete }, instagramConnection: { findUnique: m.current, upsert: m.upsert } }));
});

it('consumes the prefixed state, verifies and subscribes before writing a paused Unified connection', async () => {
  const response = await GET(request());
  expect(response.headers.get('location')).toBe('https://flow.smartbrew.tech/portal/instagram?view=flows&flow=followers&status=unified_connected');
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(response.headers.get('referrer-policy')).toBe('no-referrer');
  expect(m.consume).toHaveBeenCalledWith({ where: { tokenHash: 'session', memberId: 'owner', oauthStateHash: `hash:${state}`, oauthExpiresAt: { gt: expect.any(Date) }, expiresAt: { gt: expect.any(Date) } }, data: { oauthStateHash: 'hash:ul-pending-pending' } });
  expect(m.exchange).toHaveBeenCalledWith('oauth-code', 'https://flow.smartbrew.tech');
  expect(m.subscribe).toHaveBeenCalledWith('private-token', '222', 'UNIFIED');
  expect(m.subscribe.mock.invocationCallOrder[0]).toBeLessThan(m.transaction.mock.invocationCallOrder[0]);
  expect(m.guard.mock.calls.map(call => call[1])).toEqual(['111', '222']);
  expect(m.upsert).toHaveBeenCalledWith({ where: { memberId: 'owner' }, create: expect.objectContaining({ memberId: 'owner', instagramId: '222', loginType: 'UNIFIED', unifiedSubjectIdHash: 'subject:111', metaSubjectIdHash: 'subject:222', clientBusinessId: '333', loginConfigId: '444', encryptedToken: 'sealed', webhookSubscribed: true, automationEnabled: false, grantedScopes }), update: expect.objectContaining({ automationEnabled: false }) });
  expect(JSON.stringify(m.upsert.mock.calls)).not.toContain('private-token');
});

it('preserves the same-account legacy history and subject mapping in place', async () => {
  m.find.mockResolvedValueOnce(original).mockResolvedValueOnce({ memberId: 'owner' });
  m.current.mockResolvedValue(original);
  expect((await GET(request())).headers.get('location')).toContain('status=unified_connected');
  expect(m.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: expect.objectContaining({ instagramId: '222', metaSubjectIdHash: original.metaSubjectIdHash, unifiedSubjectIdHash: 'subject:111', legacyAuthorizationEndedAt: expect.any(Date), automationEnabled: false }) }));
});

it('rejects different accounts, owners and changed business subjects before subscribing', async () => {
  for (const row of [{ ...original, instagramId: '999' }, { ...original, clientBusinessId: '999' }, { ...original, unifiedSubjectIdHash: 'other-system-subject' }]) {
    m.find.mockResolvedValueOnce(row);
    expect((await GET(request())).headers.get('location')).toContain('status=unified_account_mismatch');
  }
  m.find.mockResolvedValueOnce(null).mockResolvedValueOnce({ memberId: 'somebody-else' });
  expect((await GET(request())).headers.get('location')).toContain('status=unified_account_mismatch');
  expect(m.subscribe).not.toHaveBeenCalled();
  expect(m.upsert).not.toHaveBeenCalled();
});

it('leaves an existing authorization intact after subscription failure or cancellation during exchange', async () => {
  m.subscribe.mockRejectedValueOnce(Error('provider error'));
  expect((await GET(request())).headers.get('location')).toContain('status=unified_failed');
  expect(m.transaction).not.toHaveBeenCalled();
  m.complete.mockResolvedValue({ count: 0 });
  expect((await GET(request())).headers.get('location')).toContain('status=unified_failed');
  expect(m.upsert).not.toHaveBeenCalled();
});

it('rejects untrusted host, review sessions, stale state and legacy OAuth prefix', async () => {
  expect((await GET(request(undefined, 'attacker.test'))).status).toBe(400);
  m.session.mockResolvedValueOnce({ tokenHash: 'session', memberId: 'owner', oauthExpiresAt: new Date(), member: { reviewExpiresAt: new Date() } });
  expect((await GET(request())).headers.get('location')).toContain('status=invalid_state');
  expect((await GET(request(`state=${'a'.repeat(64)}&code=x`))).headers.get('location')).toContain('status=invalid_state');
  m.consume.mockResolvedValue({ count: 0 });
  expect((await GET(request())).headers.get('location')).toContain('status=invalid_state');
  expect(m.exchange).not.toHaveBeenCalled();
});

it('reports multiple accounts and missing permissions without exposing provider details', async () => {
  m.exchange.mockRejectedValueOnce(new InstagramUnifiedLoginError('multiple_accounts')).mockRejectedValueOnce(new InstagramUnifiedLoginError('insufficient_permissions'));
  expect((await GET(request())).headers.get('location')).toContain('status=unified_multiple_accounts');
  expect((await GET(request())).headers.get('location')).toContain('status=unified_insufficient_permissions');
  expect(m.subscribe).not.toHaveBeenCalled();
});
