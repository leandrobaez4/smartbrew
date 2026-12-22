import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  updateEvents: vi.fn(), deleteEvents: vi.fn(), findEvents: vi.fn(),
  updateConnections: vi.fn(), findConnections: vi.fn(), refresh: vi.fn(),
  inboxUpdate: vi.fn(), inboxDelete: vi.fn(), executeRaw: vi.fn(), linkClickDelete: vi.fn(),
  open: vi.fn(), seal: vi.fn(), enqueue: vi.fn(), refreshSmartBrew: vi.fn(), deleteOAuthStates: vi.fn(), deleteSignupLimits: vi.fn(), deleteSignups: vi.fn(),
}));
vi.mock('@/lib/portal', () => ({ portalDb: {
  instagramAutomationEvent: { updateMany: mocks.updateEvents, deleteMany: mocks.deleteEvents, findMany: mocks.findEvents },
  instagramConnection: { updateMany: mocks.updateConnections, findMany: mocks.findConnections },
  smartBrewInstagramOAuthState: { deleteMany: mocks.deleteOAuthStates },
  flowSignupLimit: { deleteMany: mocks.deleteSignupLimits },
  flowSignup: { deleteMany: mocks.deleteSignups },
  flowInboxMessage: { updateMany: mocks.inboxUpdate, deleteMany: mocks.inboxDelete },
  $executeRaw: mocks.executeRaw,
  flowLinkClickDay: { deleteMany: mocks.linkClickDelete },
} }));
vi.mock('@/lib/portal-crypto', () => ({ openToken: mocks.open, sealToken: mocks.seal }));
vi.mock('@/lib/instagram-login', () => ({ refreshInstagramAccessToken: mocks.refresh }));
vi.mock('@/lib/queue/instagram-automation', () => ({ enqueueInstagramAutomationEvent: mocks.enqueue }));
vi.mock('@/lib/smartbrew-instagram-credential', () => ({ refreshSmartBrewInstagramCredential: mocks.refreshSmartBrew }));

vi.mock('./flow-engine', () => ({ maintainFlowRuns: vi.fn() }));

import { maintainInstagramAutomations } from './instagram-automation-maintenance';

const now = new Date('2026-12-20T03:00:00.000Z');
beforeEach(() => {
  vi.resetAllMocks();
  mocks.updateEvents.mockResolvedValue({ count: 1 });
  mocks.deleteEvents.mockResolvedValue({ count: 2 });
  mocks.updateConnections.mockResolvedValue({ count: 1 });
  mocks.findConnections.mockResolvedValue([]);
  mocks.findEvents.mockResolvedValue([]);
  mocks.refreshSmartBrew.mockResolvedValue('not_due');
  mocks.deleteOAuthStates.mockResolvedValue({ count: 0 });
  mocks.deleteSignupLimits.mockResolvedValue({ count: 0 });
  mocks.deleteSignups.mockResolvedValue({ count: 0 });
});
afterEach(() => vi.unstubAllEnvs());

it('removes old events and never retries a possibly delivered send', async () => {
  mocks.findEvents.mockResolvedValue([{ id: 'queued-event' }]);
  await expect(maintainInstagramAutomations(now)).resolves.toMatchObject({ uncertain: 1, removed: 2, elapsed: 1, requeued: 1 });
  expect(mocks.updateEvents).toHaveBeenCalledWith({ where: { status: 'PROCESSING', updatedAt: { lt: new Date('2026-12-20T02:50:00.000Z') } }, data: { status: 'UNCERTAIN', errorCode: 'stale_claim' } });
  expect(mocks.deleteEvents).toHaveBeenCalledWith({ where: { createdAt: { lt: new Date('2026-11-20T03:00:00.000Z') } } });
  expect(mocks.findEvents).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ status: 'QUEUED' }) }));
  expect(mocks.updateEvents).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ OR: expect.arrayContaining([{ kind: 'LIVE_COMMENT', occurredAt: { lte: new Date('2026-12-20T02:58:00.000Z') } }]) }) }));
  expect(mocks.findEvents).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ OR: expect.arrayContaining([{ kind: 'LIVE_COMMENT', occurredAt: { gt: new Date('2026-12-20T02:58:00.000Z') } }]) }) }));
  expect(mocks.enqueue).toHaveBeenCalledExactlyOnceWith('queued-event');
});

it('renews only the exact credential generation that was read and keeps an active token on failure', async () => {
  const authorizedAt = new Date('2026-11-01T00:00:00Z');
  const expiresAt = new Date('2027-02-18T03:00:00Z');
  mocks.findConnections.mockResolvedValue([
    { id: 'A', memberId: 'member-A', encryptedToken: 'cipherA', authorizedAt },
    { id: 'B', memberId: 'member-B', encryptedToken: 'cipherB', authorizedAt },
  ]);
  mocks.open.mockImplementation(cipher => cipher === 'cipherA' ? 'tokenA' : 'tokenB');
  mocks.refresh.mockImplementation(token => token === 'tokenA' ? Promise.resolve({ token: 'freshA', expiresAt }) : Promise.reject(new Error('provider failure')));
  mocks.seal.mockReturnValue('newCipherA');
  await expect(maintainInstagramAutomations(now)).resolves.toMatchObject({ refreshed: 1, refreshFailed: 1 });
  expect(mocks.seal).toHaveBeenCalledExactlyOnceWith('freshA', 'member-A');
  expect(mocks.updateConnections).toHaveBeenCalledWith({ where: expect.objectContaining({ id: 'A', memberId: 'member-A', authorizedAt, encryptedToken: 'cipherA' }), data: { encryptedToken: 'newCipherA', expiresAt } });
  expect(mocks.updateConnections).toHaveBeenCalledTimes(2);
});

it('includes the reserved account in daily maintenance and isolates its failures', async () => {
  mocks.refreshSmartBrew.mockResolvedValue('refreshed');
  await expect(maintainInstagramAutomations(now)).resolves.toMatchObject({ smartBrewRefresh: 'refreshed' });
  expect(mocks.refreshSmartBrew).toHaveBeenCalledWith(now);
  expect(mocks.deleteOAuthStates).toHaveBeenCalledWith({ where: { expiresAt: { lte: now } } });
  expect(mocks.deleteSignupLimits).toHaveBeenCalledWith({ where: { windowEnd: { lte: now } } });
  expect(mocks.deleteSignups).toHaveBeenCalledWith({ where: { expiresAt: { lte: now } } });
  mocks.refreshSmartBrew.mockRejectedValue(new Error('provider failure'));
  await expect(maintainInstagramAutomations(now)).resolves.toMatchObject({ smartBrewRefresh: 'failed', removed: 2 });
});
