import { beforeEach, expect, it, vi } from 'vitest';
const m = vi.hoisted(() => ({ session: vi.fn(), transaction: vi.fn(), context: vi.fn(), authorize: vi.fn(), find: vi.fn(), decrypt: vi.fn(), list: vi.fn() }));
vi.mock('@/lib/portal', () => ({ portalSession: m.session, portalDb: { $transaction: m.transaction } }));
vi.mock('@/lib/flow-workspace', () => ({ getFlowWorkspaceContext: m.context, authorizeFlowWorkspace: m.authorize, FLOW_WORKSPACE_MANAGERS: ['OWNER', 'ADMIN', 'EDITOR'] }));
vi.mock('@/lib/portal-crypto', () => ({ openToken: m.decrypt }));
vi.mock('@/lib/instagram-login', async () => await import('../../../../lib/instagram-login'));
vi.mock('@/lib/flow-media', () => ({ FlowMediaUnavailable: Error, listFlowMedia: m.list }));
import { GET } from './route';
const req = new Request('https://flow.smartbrew.tech/api/flow/media?kind=posts&ownerId=unrelated');
beforeEach(() => { vi.resetAllMocks(); m.session.mockResolvedValue({ memberId: 'editor' }); m.context.mockResolvedValue({ ownerId: 'owner', canManage: true, review: false }); m.authorize.mockResolvedValue(true); m.transaction.mockImplementation(work => work({ instagramConnection: { findUnique: m.find } })); m.find.mockResolvedValue({ instagramId: '456', encryptedToken: 'encrypted', memberId: 'owner', expiresAt: new Date(Date.now() + 10000), grantedScopes: ['instagram_business_basic'], loginType: 'INSTAGRAM' }); m.decrypt.mockReturnValue('synthetic-token'); m.list.mockResolvedValue([{ id: 'post' }]); });
it('uses selected authorized workspace, never an owner ID supplied by caller', async () => {
  const response = await GET(req);
  expect(response.status).toBe(200);
  expect(m.find).toHaveBeenCalledWith(expect.objectContaining({ where: { memberId: 'owner' } }));
  expect(m.decrypt).toHaveBeenCalledWith('encrypted', 'owner');
  expect(m.list).toHaveBeenCalledWith('synthetic-token', '456', 'posts', 'INSTAGRAM');
  expect(await response.json()).toEqual({ items: [{ id: 'post' }] });
});
it('requires a valid session and automation management role', async () => {
  m.session.mockResolvedValue(null);
  expect((await GET(req)).status).toBe(401);
  m.session.mockResolvedValue({ memberId: 'agent' }); m.context.mockResolvedValue({ canManage: false });
  expect((await GET(req)).status).toBe(403);
  expect(m.list).not.toHaveBeenCalled();
});
it('rejects a revoked role after the transaction checks it', async () => {
  m.authorize.mockResolvedValue(false);
  expect((await GET(req)).status).toBe(403);
  expect(m.list).not.toHaveBeenCalled();
});

it('supports the selected Unified account and rejects legacy-only permissions on it', async () => {
  const unified = { instagramId: '456', encryptedToken: 'encrypted', memberId: 'owner', expiresAt: new Date(Date.now() + 10000), grantedScopes: ['instagram_basic'], loginType: 'UNIFIED' };
  m.find.mockResolvedValue(unified);
  expect((await GET(req)).status).toBe(200);
  expect(m.list).toHaveBeenCalledWith('synthetic-token', '456', 'posts', 'UNIFIED');
  m.list.mockClear();
  m.find.mockResolvedValue({ ...unified, grantedScopes: ['instagram_business_basic'] });
  expect((await GET(req)).status).toBe(403);
  expect(m.list).not.toHaveBeenCalled();
});
