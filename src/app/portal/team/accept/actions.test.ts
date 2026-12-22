import { beforeEach, expect, it, vi } from 'vitest';
const m = vi.hoisted(() => ({ invitation: vi.fn(), member: vi.fn(), session: vi.fn(), transaction: vi.fn(), start: vi.fn(), select: vi.fn(), hash: vi.fn(), lock: vi.fn(), sessionLookup: vi.fn(), consume: vi.fn(), create: vi.fn(), membership: vi.fn() }));
vi.mock('argon2', () => ({ hash: m.hash }));
vi.mock('next/navigation', () => ({ redirect: (path: string) => { throw new Error(`redirect:${path}`); } }));
vi.mock('@/lib/portal', () => ({ portalSession: m.session, startPortalSession: m.start, portalDb: { flowWorkspaceInvitation: { findUnique: m.invitation }, portalMember: { findUnique: m.member }, $transaction: m.transaction } }));
vi.mock('@/lib/flow-workspace', () => ({ selectFlowWorkspace: m.select }));
vi.mock('@/lib/portal-crypto', async () => await import('../../../../lib/portal-crypto'));
import { acceptTeamInvitation } from './actions';
const invite = { workspaceId: 'business-owner', email: 'guest@example.test', tokenHash: 'hashed', role: 'AGENT', expiresAt: new Date(Date.now() + 360000) };
const form = () => { const f = new FormData(); f.set('token', 'a'.repeat(64)); f.set('password', 'temporary-test-password'); return f; };
beforeEach(() => {
  vi.resetAllMocks();
  m.invitation.mockResolvedValue(invite);
  m.member.mockResolvedValue(null);
  m.session.mockResolvedValue(null);
  m.hash.mockResolvedValue('new-password-hash');
  m.lock.mockResolvedValue({ count: 1 });
  m.consume.mockResolvedValue({ count: 1 });
  m.sessionLookup.mockResolvedValue({ tokenHash: 'existing-session' });
  m.create.mockResolvedValue({ id: 'guest' });
  m.transaction.mockImplementation(async work => work({ portalMember: { updateMany: m.lock, create: m.create }, portalSession: { findFirst: m.sessionLookup }, flowWorkspaceInvitation: { deleteMany: m.consume }, flowWorkspaceMembership: { upsert: m.membership } }));
});
it('creates a team-only account and consumes the invitation before granting membership', async () => {
  await expect(acceptTeamInvitation({ error: '' }, form())).rejects.toThrow('redirect:/portal/instagram');
  expect(m.create).toHaveBeenCalledWith({ data: { email: invite.email, passwordHash: 'new-password-hash', ownsFlowWorkspace: false } });
  expect(m.consume.mock.invocationCallOrder[0]).toBeLessThan(m.membership.mock.invocationCallOrder[0]);
  expect(m.start).toHaveBeenCalledWith('guest');
  expect(m.select).toHaveBeenCalledWith('business-owner', undefined);
});
it('requires the existing account session and preserves its password hash', async () => {
  const member = { id: 'existing', disabled: false, reviewExpiresAt: null, passwordHash: 'preserved' };
  m.member.mockResolvedValue(member);
  m.session.mockResolvedValue({ memberId: 'unrelated' });
  expect((await acceptTeamInvitation({ error: '' }, form())).error).toContain('Ingresá con la cuenta invitada');
  expect(m.transaction).not.toHaveBeenCalled();
  m.session.mockResolvedValue({ memberId: 'existing', tokenHash: 'existing-session' });
  await expect(acceptTeamInvitation({ error: '' }, form())).rejects.toThrow('redirect:/portal/instagram');
  expect(m.hash).not.toHaveBeenCalled();
  expect(m.create).not.toHaveBeenCalled();
  expect(m.membership.mock.calls[0][0].create.memberId).toBe(member.id);
});
it('stops activation on a replay or concurrent consumption', async () => {
  m.consume.mockResolvedValue({ count: 0 });
  expect((await acceptTeamInvitation({ error: '' }, form())).error).toContain('ya se usó');
  expect(m.create).not.toHaveBeenCalled();
  expect(m.membership).not.toHaveBeenCalled();
});
