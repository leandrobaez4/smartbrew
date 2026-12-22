import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  portalSession: vi.fn(),
  consumeState: vi.fn(),
  transaction: vi.fn(),
  member: vi.fn(),
  completeSession: vi.fn(),
  upsertConnection: vi.fn(),
  existingConnection: vi.fn(),
  deleteConnection: vi.fn(),
  exchange: vi.fn(),
  profile: vi.fn(),
  guard: vi.fn(),
  smartBrewAuthorization: vi.fn(),
}));

vi.mock('@/lib/flow-workspace', () => ({ personalFlowWorkspace: vi.fn(async () => true) }));
vi.mock('@/lib/portal', () => ({
  portalSession: m.portalSession,
  portalDb: {
    portalSession: { updateMany: m.consumeState },
    $transaction: m.transaction,
  },
}));
vi.mock('@/lib/portal-crypto', () => ({
  hashSecret: (value: string) => `hash:${value}`,
  randomSecret: () => 'pending-secret',
  sealToken: () => 'encrypted-token',
}));
vi.mock('@/lib/instagram-login', () => ({
  INSTAGRAM_OAUTH_STATE_TTL_MS: 10 * 60_000,
  exchangeInstagramCode: m.exchange,
  instagramProfile: m.profile,
  instagramLoginConfig: () => ({ origin: 'https://www.smartbrew.tech' }),
}));
vi.mock('@/lib/instagram-authorization-guard', () => {
  class InstagramAuthorizationRevokedError extends Error {}
  return {
    guardInstagramOAuthCompletion: m.guard,
    InstagramAuthorizationRevokedError,
  };
});
vi.mock('../../../../lib/instagram-signed-request', () => ({
  instagramSubjectHash: (value: string) => `subject-hash:${value}`,
}));
vi.mock('@/lib/smartbrew-instagram-oauth', () => ({ completeSmartBrewInstagramAuthorization: m.smartBrewAuthorization }));

import { GET } from './route';

const state = 'a'.repeat(64);
const oauthExpiresAt = new Date('2026-11-13T12:10:00Z');
const oauthStartedAt = new Date('2026-11-13T12:00:00Z');
const grantedScopes = ['instagram_business_basic', 'instagram_business_manage_messages', 'instagram_business_manage_comments'];

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('INSTAGRAM_PORTAL_ORIGIN', 'https://www.smartbrew.tech');
  vi.stubEnv('INSTAGRAM_FLOW_ORIGIN', '');
  m.portalSession.mockResolvedValue({
    tokenHash: 'session-token-hash',
    memberId: 'member-1',
    oauthExpiresAt,
  });
  m.consumeState.mockResolvedValue({ count: 1 });
  m.member.mockResolvedValue({ count: 1 });
  m.completeSession.mockResolvedValue({ count: 1 });
  m.upsertConnection.mockResolvedValue({});
  m.existingConnection.mockResolvedValue(null);
  m.exchange.mockResolvedValue({
    token: 'long-token',
    expiresAt: new Date('2027-01-12T12:00:00Z'),
    subjectId: '111',
    grantedScopes,
  });
  m.profile.mockResolvedValue({ id: '111', user_id: '222', username: 'reviewer' });
  m.transaction.mockImplementation(callback => callback({
    portalMember: { updateMany: m.member },
    portalSession: { updateMany: m.completeSession },
    instagramConnection: { upsert: m.upsertConnection, findUnique: m.existingConnection, delete: m.deleteConnection },
  }));
});
afterEach(() => vi.unstubAllEnvs());

function request() {
  return new NextRequest(`https://www.smartbrew.tech/api/instagram/callback?state=${state}&code=oauth-code`);
}

it('stores the app-scoped subject separately from the professional account ID', async () => {
  const response = await GET(request());
  expect(response.headers.get('location')).toBe('https://www.smartbrew.tech/portal/instagram?status=connected');
  expect(m.guard).toHaveBeenCalledWith(expect.anything(), '111', oauthStartedAt);
  expect(m.upsertConnection).toHaveBeenCalledWith({
    where: { memberId: 'member-1' },
    create: {
      memberId: 'member-1',
      instagramId: '222',
      metaSubjectIdHash: 'subject-hash:111',
      username: 'reviewer',
      encryptedToken: 'encrypted-token',
      expiresAt: new Date('2027-01-12T12:00:00Z'),
      authorizedAt: oauthStartedAt,
      grantedScopes,
      automationEnabled: false,
      webhookSubscribed: false,
    },
    update: {
      instagramId: '222',
      metaSubjectIdHash: 'subject-hash:111',
      username: 'reviewer',
      encryptedToken: 'encrypted-token',
      expiresAt: new Date('2027-01-12T12:00:00Z'),
      authorizedAt: oauthStartedAt,
      grantedScopes,
      automationEnabled: false,
      webhookSubscribed: false,
    },
  });
});

it('routes SmartBrew authorization states to their admin-only callback and not the client portal', async () => {
  m.smartBrewAuthorization.mockResolvedValue('connected');
  const adminRequest = new NextRequest(`https://www.smartbrew.tech/api/instagram/callback?state=sb-${state}&code=oauth-code`);
  const response = await GET(adminRequest);
  expect(response.headers.get('location')).toBe('https://www.smartbrew.tech/admin/instagram?smartbrew=connected');
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(response.headers.get('Referrer-Policy')).toBe('no-referrer');
  expect(m.smartBrewAuthorization).toHaveBeenCalledWith(adminRequest.nextUrl.searchParams);
  expect(m.portalSession).not.toHaveBeenCalled();
  expect(m.exchange).not.toHaveBeenCalled();
});

it('completes Flow authorization with the same trusted origin as the customer session', async () => {
  vi.stubEnv('INSTAGRAM_FLOW_ORIGIN', 'https://flow.smartbrew.tech');
  const flowRequest = new NextRequest(`https://flow.smartbrew.tech/api/instagram/callback?state=${state}&code=oauth-code`);
  const response = await GET(flowRequest);
  expect(response.headers.get('location')).toBe('https://flow.smartbrew.tech/portal/instagram?status=connected');
  expect(m.exchange).toHaveBeenCalledWith('oauth-code', 'https://flow.smartbrew.tech');
});

it('rejects unregistered hosts and admin authorization on the Flow host before consuming state', async () => {
  const flowRequest = new NextRequest(`https://flow.smartbrew.tech/api/instagram/callback?state=${state}&code=oauth-code`);
  expect((await GET(flowRequest)).status).toBe(400);
  vi.stubEnv('INSTAGRAM_FLOW_ORIGIN', 'https://flow.smartbrew.tech');
  const wrongHost = new NextRequest(`https://evil.example/api/instagram/callback?state=${state}&code=oauth-code`, { headers: { 'x-forwarded-host': 'flow.smartbrew.tech' } });
  expect((await GET(wrongHost)).status).toBe(400);
  const wrongAdminHost = new NextRequest(`https://flow.smartbrew.tech/api/instagram/callback?state=sb-${state}&code=oauth-code`);
  expect((await GET(wrongAdminHost)).status).toBe(400);
  expect(m.consumeState).not.toHaveBeenCalled();
  expect(m.smartBrewAuthorization).not.toHaveBeenCalled();
  expect(m.exchange).not.toHaveBeenCalled();
});

it('clears old account history and rules by deleting the prior connection on an account switch', async () => {
  m.existingConnection.mockResolvedValue({ id: 'prior-connection', instagramId: '333', metaSubjectIdHash: 'subject-hash:444', authorizedAt: new Date('2026-11-12T10:00:00Z') });
  const response = await GET(request());
  expect(response.headers.get('location')).toContain('status=connected');
  expect(m.deleteConnection).toHaveBeenCalledWith({ where: { id: 'prior-connection' } });
  expect(m.deleteConnection.mock.invocationCallOrder[0]).toBeLessThan(m.upsertConnection.mock.invocationCallOrder[0]);
});

it('preserves same-account rules while pausing automation for reauthorization', async () => {
  m.existingConnection.mockResolvedValue({ id: 'same-connection', instagramId: '222', metaSubjectIdHash: 'subject-hash:111', authorizedAt: new Date('2026-11-12T10:00:00Z') });
  await GET(request());
  expect(m.deleteConnection).not.toHaveBeenCalled();
  expect(m.upsertConnection).toHaveBeenCalledWith(expect.objectContaining({ update: expect.objectContaining({ automationEnabled: false, webhookSubscribed: false, authorizedAt: oauthStartedAt }) }));
});

it('cannot replace a newer authorization with an older callback', async () => {
  m.existingConnection.mockResolvedValue({ id: 'new-connection', instagramId: '333', metaSubjectIdHash: 'subject-hash:444', authorizedAt: new Date('2026-11-13T12:01:00Z') });
  const response = await GET(request());
  expect(response.headers.get('location')).toContain('status=failed');
  expect(m.deleteConnection).not.toHaveBeenCalled();
  expect(m.upsertConnection).not.toHaveBeenCalled();
});

it('does not downgrade an existing Unified connection through the legacy callback', async () => {
  m.existingConnection.mockResolvedValue({ id: 'unified-connection', instagramId: '222', metaSubjectIdHash: 'subject-hash:111', loginType: 'UNIFIED', authorizedAt: new Date('2026-11-12T10:00:00Z') });
  expect((await GET(request())).headers.get('location')).toContain('status=failed');
  expect(m.deleteConnection).not.toHaveBeenCalled();
  expect(m.upsertConnection).not.toHaveBeenCalled();
});

it('fails closed when the token exchange and /me disagree on the app-scoped subject', async () => {
  m.exchange.mockResolvedValue({
    token: 'long-token',
    expiresAt: new Date('2027-01-12T12:00:00Z'),
    subjectId: '999',
  });
  const response = await GET(request());
  expect(response.headers.get('location')).toBe('https://www.smartbrew.tech/portal/instagram?status=failed');
  expect(m.transaction).not.toHaveBeenCalled();
  expect(m.upsertConnection).not.toHaveBeenCalled();
});
