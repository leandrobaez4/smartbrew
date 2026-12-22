import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ cookie: vi.fn(), set: vi.fn(), own: vi.fn(), memberships: vi.fn(), membership: vi.fn(), require: vi.fn(), memberLock: vi.fn(), session: vi.fn(), membershipLock: vi.fn(), resetOAuth: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: mocks.cookie, set: mocks.set }) }));
vi.mock('next/navigation', () => ({ redirect: (path: string) => { throw new Error(`redirect:${path}`); } }));
vi.mock('./portal', () => ({ requirePortal: mocks.require, portalDb: { flowWorkspace: { findUnique: mocks.own }, flowWorkspaceMembership: { findMany: mocks.memberships, findFirst: mocks.membership }, portalSession: { updateMany: mocks.resetOAuth } } }));
import { authorizeFlowWorkspace, getFlowWorkspaceContext, personalFlowWorkspace, requireFlowWorkspace, selectFlowWorkspace, type FlowSession } from './flow-workspace';
import type { Prisma } from '@prisma/client';

const owner = { memberId: 'alice', tokenHash: 'session-id', member: { ownsFlowWorkspace: true, reviewExpiresAt: null, disabled: false } } as FlowSession;
const agent = { memberId: 'bob', tokenHash: 'agent-session', member: { ownsFlowWorkspace: false, reviewExpiresAt: null, disabled: false } } as FlowSession;
const member = { role: 'AGENT', workspace: { id: 'alice', name: 'Tienda' } };
const tx = { portalMember: { updateMany: mocks.memberLock }, portalSession: { findFirst: mocks.session }, flowWorkspaceMembership: { updateMany: mocks.membershipLock } } as unknown as Prisma.TransactionClient;
beforeEach(() => {
  vi.resetAllMocks();
  mocks.memberships.mockResolvedValue([]);
  mocks.own.mockResolvedValue({ name: 'Negocio' });
  mocks.memberLock.mockResolvedValue({ count: 1 });
  mocks.session.mockResolvedValue({ tokenHash: 'session-id' });
  mocks.membershipLock.mockResolvedValue({ count: 1 });
});
it('keeps owner and credential identity unchanged with a forged workspace cookie', async () => {
  mocks.cookie.mockReturnValue({ value: 'unrelated' });
  const context = await getFlowWorkspaceContext(owner);
  expect(context).toMatchObject({ actorId: 'alice', workspaceId: 'alice', ownerId: 'alice', role: 'OWNER', canManage: true, canReply: true });
  expect(await personalFlowWorkspace(owner)).toBe(true);
});
it('selects authorized shared contexts and applies agent restrictions', async () => {
  mocks.memberships.mockResolvedValue([member]);
  const context = await getFlowWorkspaceContext(agent);
  expect(context).toMatchObject({ actorId: 'bob', ownerId: 'alice', role: 'AGENT', isOwner: false, canManage: false, canReply: true });
  expect(await personalFlowWorkspace(agent)).toBe(false);
  expect(await authorizeFlowWorkspace(tx, context!, ['OWNER'])).toBe(false);
  expect(mocks.memberLock).not.toHaveBeenCalled();
  expect(await authorizeFlowWorkspace(tx, context!, ['AGENT'])).toBe(true);
  expect(mocks.membershipLock).toHaveBeenCalledWith({ where: { workspaceId: 'alice', memberId: 'bob', role: 'AGENT' }, data: { role: 'AGENT' } });
});
it('blocks a shared action after its membership changed', async () => {
  mocks.memberships.mockResolvedValue([member]);
  const context = await getFlowWorkspaceContext(agent);
  mocks.membershipLock.mockResolvedValue({ count: 0 });
  expect(await authorizeFlowWorkspace(tx, context!, ['AGENT'])).toBe(false);
});
it('denies a team-only member after revocation rather than inventing a personal workspace', async () => {
  mocks.require.mockResolvedValue(agent);
  await expect(requireFlowWorkspace()).rejects.toThrow('redirect:/portal/team/no-access');
});
it('never resolves a shared workspace for the isolated reviewer', async () => {
  mocks.cookie.mockReturnValue({ value: 'alice' });
  const review = { ...owner, memberId: 'review', member: { ...owner.member, reviewExpiresAt: new Date(Date.now() + 30_000) } } as FlowSession;
  expect(await getFlowWorkspaceContext(review)).toMatchObject({ ownerId: 'review', isOwner: true, review: true });
  expect(mocks.memberships).not.toHaveBeenCalled();
});
it('does not allow legacy personal mutations while a shared workspace is selected', async () => {
  mocks.cookie.mockReturnValue({ value: 'other-owner' });
  mocks.membership.mockResolvedValue({ memberId: 'alice' });
  expect(await personalFlowWorkspace(owner)).toBe(false);
});
it('clears pending OAuth state when changing workspace', async () => {
  await selectFlowWorkspace('other-owner', owner);
  expect(mocks.resetOAuth).toHaveBeenCalledWith({ where: { tokenHash: owner.tokenHash, memberId: owner.memberId }, data: { oauthStateHash: null, oauthExpiresAt: null } });
  expect(mocks.set).toHaveBeenCalledWith('smartbrew_flow_workspace', 'other-owner', expect.objectContaining({ httpOnly: true }));
});
