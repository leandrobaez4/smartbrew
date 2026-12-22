import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const m = vi.hoisted(() => ({ auth: vi.fn(), authorize: vi.fn(), ensure: vi.fn(), transaction: vi.fn(), member: vi.fn(), membership: vi.fn(), previous: vi.fn(), upsert: vi.fn(), mail: vi.fn(), updateMembership: vi.fn(), revokeKeys: vi.fn() }));
vi.mock('@/lib/flow-workspace', () => ({ authorizeFlowWorkspace: m.authorize, requireFlowWorkspace: m.auth, ensureFlowWorkspace: m.ensure }));
vi.mock('@/lib/portal', () => ({ portalDb: { $transaction: m.transaction } }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/portal-email', () => ({ portalEmailConfig: m.mail }));
vi.mock('@/lib/portal-crypto', async () => await import('../../../lib/portal-crypto'));
import { changeWorkspaceMember, inviteWorkspaceMember } from './workspace-actions';
import { hashSecret } from '@/lib/portal-crypto';
const mail = vi.fn();
const context = { workspaceId: 'owner', ownerId: 'owner', actorId: 'owner', role: 'OWNER', review: false };
const form = (role = 'AGENT', workspaceId = 'owner') => { const f = new FormData(); f.set('workspaceId', workspaceId); f.set('email', 'guest@example.test'); f.set('role', role); return f; };
beforeEach(() => {
  vi.resetAllMocks();
  m.auth.mockResolvedValue(context);
  m.authorize.mockResolvedValue(true);
  m.member.mockResolvedValue(null);
  m.previous.mockResolvedValue(null);
  m.mail.mockReturnValue({ key: 'synthetic-key', from: 'flow@example.test', loginUrl: 'https://flow.smartbrew.tech/portal/login' });
  m.transaction.mockImplementation(async work => work({ portalMember: { findUnique: m.member }, flowWorkspaceMembership: { findUnique: m.membership }, flowWorkspaceInvitation: { findUnique: m.previous, upsert: m.upsert } }));
  mail.mockResolvedValue(Response.json({ id: 'fixture-email' }));
  vi.stubGlobal('fetch', mail);
});
afterEach(() => vi.unstubAllGlobals());
it('sends only the recipient the single-use token and stores its hash', async () => {
  const result = await inviteWorkspaceMember({ message: '' }, form());
  expect(result.success).toBe(true);
  expect(mail).toHaveBeenCalledOnce();
  const payload = JSON.parse(mail.mock.calls[0][1].body);
  expect(payload.to).toEqual(['guest@example.test']);
  const token = payload.text.match(/#token=([a-f0-9]{64})/)[1];
  const saved = m.upsert.mock.calls[0][0].create;
  expect(saved.tokenHash).toBe(hashSecret(token));
  expect(JSON.stringify(saved)).not.toContain(token);
  expect(JSON.stringify(result)).not.toContain(token);
});
it('never reveals the bearer token to the inviter if delivery cannot be confirmed', async () => {
  mail.mockRejectedValue(Error('timeout'));
  const result = await inviteWorkspaceMember({ message: '' }, form());
  expect(result.success).toBeUndefined();
  expect(result.message).toContain('No se confirmó');
  expect(Object.keys(result)).toEqual(['message']);
});
it('rejects a stale workspace form and a non-owner invitation to ADMIN', async () => {
  await inviteWorkspaceMember({ message: '' }, form('AGENT', 'other'));
  m.auth.mockResolvedValue({ ...context, role: 'ADMIN' });
  await inviteWorkspaceMember({ message: '' }, form('ADMIN'));
  expect(mail).not.toHaveBeenCalled();
  expect(m.transaction).not.toHaveBeenCalled();
});
it('does not permit an administrator to replace an owner-created ADMIN invitation', async () => {
  m.auth.mockResolvedValue({ ...context, role: 'ADMIN' });
  m.previous.mockResolvedValue({ role: 'ADMIN', expiresAt: new Date(Date.now() + 60000) });
  await inviteWorkspaceMember({ message: '' }, form());
  expect(m.upsert).not.toHaveBeenCalled();
  expect(mail).not.toHaveBeenCalled();
});
it('permanently revokes API credentials on collaborator demotion', async () => {
  m.updateMembership.mockResolvedValue({ count: 1 });
  m.transaction.mockImplementation(async work => work({ flowWorkspaceMembership: { updateMany: m.updateMembership }, flowApiKey: { updateMany: m.revokeKeys } }));
  const f = new FormData(); f.set('operation', 'role'); f.set('memberId', 'former-admin'); f.set('role', 'AGENT'); f.set('workspaceId', 'owner');
  expect((await changeWorkspaceMember({ message: '' }, f)).success).toBe(true);
  expect(m.revokeKeys).toHaveBeenCalledWith({ where: { createdById: 'former-admin', connection: { memberId: 'owner' }, revokedAt: null }, data: { revokedAt: expect.any(Date) } });
});
