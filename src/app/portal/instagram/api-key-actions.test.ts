import { beforeEach, expect, it, vi } from 'vitest';
const m = vi.hoisted(() => ({ auth: vi.fn(), authorize: vi.fn(), transaction: vi.fn(), connection: vi.fn(), count: vi.fn(), create: vi.fn(), update: vi.fn() }));
vi.mock('@/lib/portal', () => ({ portalDb: { $transaction: m.transaction } }));
vi.mock('@/lib/flow-workspace', () => ({ requireFlowWorkspace: m.auth, authorizeFlowWorkspace: m.authorize }));
vi.mock('@/lib/flow-api', () => ({ FLOW_API_MAX_KEYS: 10, FLOW_API_SCOPES: ['CONTACTS', 'CATALOG', 'ANALYTICS'], issueFlowApiToken: () => ({ token: 'synthetic-private-token', tokenHash: 'hash', prefix: 'prefix' }) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
import { createFlowApiKey, revokeFlowApiKey } from './api-key-actions';

const authorizationAt = new Date('2026-11-13T14:30:00Z');
const context = { workspaceId: 'owner', ownerId: 'owner', actorId: 'admin', role: 'ADMIN', review: false };
const form = () => { const f = new FormData(); f.set('workspaceId', 'owner'); f.set('connectionId', 'connection'); f.set('authorizationAt', authorizationAt.toISOString()); f.set('name', 'CRM'); f.set('days', '30'); f.append('scopes', 'CONTACTS'); f.set('keyId', 'key'); return f; };
beforeEach(() => {
  vi.resetAllMocks();
  m.auth.mockResolvedValue(context); m.authorize.mockResolvedValue(true); m.connection.mockResolvedValue({ authorizedAt: authorizationAt }); m.count.mockResolvedValue(0); m.update.mockResolvedValue({ count: 1 });
  m.transaction.mockImplementation(async fn => fn({ instagramConnection: { findFirst: m.connection }, flowApiKey: { count: m.count, create: m.create, updateMany: m.update } }));
});
it('stores a bounded credential with a hash, never the returned private token', async () => {
  const result = await createFlowApiKey({ message: '' }, form());
  expect(result.token).toBe('synthetic-private-token');
  expect(m.connection).toHaveBeenCalledWith({ where: { id: 'connection', memberId: 'owner' }, select: { authorizedAt: true } });
  expect(m.create).toHaveBeenCalledWith({ data: expect.objectContaining({ authorizationAt, createdById: 'admin', connectionId: 'connection', tokenHash: 'hash', scopes: ['CONTACTS'], name: 'CRM' }) });
  expect(JSON.stringify(m.create.mock.calls)).not.toContain(result.token);
});
it('rejects viewer, review accounts, stale workspace, stale generation and exceeded limit', async () => {
  for (const patch of [{ role: 'VIEWER' }, { review: true }, { workspaceId: 'other' }]) {
    m.auth.mockResolvedValue({ ...context, ...patch });
    expect((await createFlowApiKey({ message: '' }, form())).token).toBeUndefined();
  }
  m.auth.mockResolvedValue(context); m.connection.mockResolvedValueOnce({ authorizedAt: new Date() });
  expect((await createFlowApiKey({ message: '' }, form())).token).toBeUndefined();
  m.count.mockResolvedValueOnce(10);
  expect((await createFlowApiKey({ message: '' }, form())).token).toBeUndefined();
  expect(m.create).not.toHaveBeenCalled();
});
it('scopes revocation to the selected workspace', async () => {
  expect((await revokeFlowApiKey({ message: '' }, form())).success).toBe(true);
  expect(m.update).toHaveBeenCalledWith({ where: { id: 'key', connectionId: 'connection', revokedAt: null, connection: { memberId: 'owner' } }, data: { revokedAt: expect.any(Date) } });
});
