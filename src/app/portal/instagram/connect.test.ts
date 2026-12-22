import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ auth: vi.fn(), transaction: vi.fn(), member: vi.fn(), connection: vi.fn(), pause: vi.fn(), session: vi.fn(), authorizationUrl: vi.fn(), unifiedUrl: vi.fn(), headers: vi.fn() }));
vi.mock('@/lib/flow-workspace', () => ({ requirePersonalFlowWorkspace: mocks.auth }));
vi.mock('@/lib/portal', () => ({ requirePortal: mocks.auth, portalDb: { $transaction: mocks.transaction }, endPortalSession: vi.fn() }));
vi.mock('@/lib/portal-crypto', () => ({ randomSecret: () => 'test-state', hashSecret: (state: string) => `hashed-${state}`, openToken: vi.fn() }));
vi.mock('@/lib/instagram-login', () => ({ authorizationUrl: mocks.authorizationUrl, instagramProfile: vi.fn(), INSTAGRAM_OAUTH_STATE_TTL_MS: 600000 }));
vi.mock('@/lib/instagram-unified-login', () => ({ unifiedAuthorizationUrl: mocks.unifiedUrl, unifiedInstagramProfile: vi.fn(), inspectUnifiedToken: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: (url: string) => { throw Error(`redirect:${url}`); } }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/headers', () => ({ headers: mocks.headers }));
import { connectInstagram, connectInstagramReviewPublishing, connectInstagramUnified } from './actions';

const version = new Date('2026-09-16T12:00:00Z');
const authorizedForm = () => { const form = new FormData(); form.set('connectionId', 'connection'); form.set('version', version.toISOString()); form.set('confirm', 'yes'); return form; };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('INSTAGRAM_PORTAL_ORIGIN', 'https://www.smartbrew.tech');
  vi.stubEnv('INSTAGRAM_FLOW_ORIGIN', '');
  mocks.headers.mockResolvedValue(new Headers({ host: 'www.smartbrew.tech' }));
  mocks.auth.mockResolvedValue({ memberId: 'owner', tokenHash: 'session-hash', member: {} });
  mocks.member.mockResolvedValue({ count: 1 }); mocks.session.mockResolvedValue({ count: 1 }); mocks.connection.mockResolvedValue(null);
  mocks.unifiedUrl.mockReturnValue('https://www.facebook.com/dialog/oauth');
  mocks.authorizationUrl.mockReturnValue('https://www.instagram.com/oauth/authorize');
  mocks.transaction.mockImplementation(fn => fn({ portalMember: { updateMany: mocks.member }, portalSession: { updateMany: mocks.session }, instagramConnection: { findUnique: mocks.connection, update: mocks.pause } }));
});
afterEach(() => vi.unstubAllEnvs());

it('starts messaging authorization for ordinary and reviewer accounts', async () => {
  await expect(connectInstagram(new FormData())).rejects.toThrow('redirect:https://www.instagram.com/oauth/authorize');
  expect(mocks.authorizationUrl).toHaveBeenCalledWith('test-state', false, 'https://www.smartbrew.tech');
  expect(mocks.session).toHaveBeenCalledWith(expect.objectContaining({ where: { tokenHash: 'session-hash', memberId: 'owner', expiresAt: { gt: expect.any(Date) } } }));
  mocks.auth.mockResolvedValue({ memberId: 'owner', tokenHash: 'session-hash', member: { reviewExpiresAt: new Date(Date.now() + 60000), reviewTokenHash: 'review' } });
  await expect(connectInstagram(new FormData())).rejects.toThrow('redirect:https://www.instagram.com/oauth/authorize');
  expect(mocks.authorizationUrl).toHaveBeenLastCalledWith('test-state', false, 'https://www.smartbrew.tech');
  await expect(connectInstagramReviewPublishing(new FormData())).rejects.toThrow('redirect:https://www.instagram.com/oauth/authorize');
  expect(mocks.authorizationUrl).toHaveBeenLastCalledWith('test-state', true, 'https://www.smartbrew.tech');
});

it('chooses Flow from the allowlisted request host and rejects untrusted host headers', async () => {
  vi.stubEnv('INSTAGRAM_FLOW_ORIGIN', 'https://flow.smartbrew.tech');
  mocks.headers.mockResolvedValue(new Headers({ host: 'flow.smartbrew.tech' }));
  await expect(connectInstagram(new FormData())).rejects.toThrow('redirect:https://www.instagram.com/oauth/authorize');
  expect(mocks.authorizationUrl).toHaveBeenCalledWith('test-state', false, 'https://flow.smartbrew.tech');
  mocks.authorizationUrl.mockClear();
  mocks.transaction.mockClear();
  mocks.headers.mockResolvedValue(new Headers({ host: 'evil.example', 'x-forwarded-host': 'flow.smartbrew.tech' }));
  await expect(connectInstagram(new FormData())).rejects.toThrow('status=configuration');
  expect(mocks.authorizationUrl).not.toHaveBeenCalled();
  expect(mocks.transaction).not.toHaveBeenCalled();
});

it('does not authorize publishing from an ordinary portal session', async () => {
  await expect(connectInstagramReviewPublishing(new FormData())).rejects.toThrow('redirect:/portal/instagram?status=configuration');
  expect(mocks.authorizationUrl).not.toHaveBeenCalled(); expect(mocks.transaction).not.toHaveBeenCalled();
});

it('requires explicit current connection confirmation to reauthorize and pause', async () => {
  mocks.connection.mockResolvedValue({ id: 'connection', updatedAt: version });
  await expect(connectInstagram(new FormData())).rejects.toThrow('status=authorization_changed');
  const stale = authorizedForm(); stale.set('connectionId', 'another');
  await expect(connectInstagram(stale)).rejects.toThrow('status=authorization_changed');
  expect(mocks.pause).not.toHaveBeenCalled(); expect(mocks.session).not.toHaveBeenCalled();
  await expect(connectInstagram(authorizedForm())).rejects.toThrow('redirect:https://www.instagram.com/oauth/authorize');
  expect(mocks.pause).toHaveBeenCalledWith({ where: { id: 'connection' }, data: { automationEnabled: false } });
});

it('starts Unified Login for a confirmed owner without pausing an existing connection', async () => {
  mocks.connection.mockResolvedValue({ id: 'connection', updatedAt: version, loginType: 'INSTAGRAM' });
  await expect(connectInstagramUnified(new FormData())).rejects.toThrow('redirect:/portal/instagram?view=flows&flow=followers&status=authorization_changed');
  expect(mocks.session).not.toHaveBeenCalled();
  await expect(connectInstagramUnified(authorizedForm())).rejects.toThrow('https://www.facebook.com/dialog/oauth');
  expect(mocks.unifiedUrl).toHaveBeenCalledWith('ul-test-state', 'https://www.smartbrew.tech');
  expect(mocks.session).toHaveBeenCalledWith(expect.objectContaining({ data: { oauthStateHash: 'hashed-ul-test-state', oauthExpiresAt: expect.any(Date) } }));
  expect(mocks.pause).not.toHaveBeenCalled();
});

it('keeps review authorization on legacy Login and prevents an implicit downgrade', async () => {
  mocks.auth.mockResolvedValue({ memberId: 'owner', tokenHash: 'session-hash', member: { reviewExpiresAt: new Date(), reviewTokenHash: 'review' } });
  await expect(connectInstagramUnified(new FormData())).rejects.toThrow('status=configuration');
  expect(mocks.unifiedUrl).not.toHaveBeenCalled();
  mocks.auth.mockResolvedValue({ memberId: 'owner', tokenHash: 'session-hash', member: {} });
  mocks.connection.mockResolvedValue({ id: 'connection', updatedAt: version, loginType: 'UNIFIED' });
  await expect(connectInstagram(authorizedForm())).rejects.toThrow('status=authorization_changed');
  expect(mocks.pause).not.toHaveBeenCalled(); expect(mocks.session).not.toHaveBeenCalled();
});
