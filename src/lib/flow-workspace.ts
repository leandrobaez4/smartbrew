import type { FlowWorkspaceRole, Prisma } from '@prisma/client';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { portalDb, requirePortal } from './portal';

export type { FlowWorkspaceRole } from '@prisma/client';
export type FlowSession = Awaited<ReturnType<typeof requirePortal>>;
export type FlowWorkspaceOption = { workspaceId: string; ownerId: string; name: string; role: FlowWorkspaceRole };
export type FlowWorkspaceContext = FlowWorkspaceOption & {
  session: FlowSession;
  actorId: string;
  isOwner: boolean;
  review: boolean;
  canManage: boolean;
  canReply: boolean;
};

const COOKIE = 'smartbrew_flow_workspace';
export const FLOW_WORKSPACE_MANAGERS: readonly FlowWorkspaceRole[] = ['OWNER', 'ADMIN', 'EDITOR'];
export const FLOW_WORKSPACE_AGENTS: readonly FlowWorkspaceRole[] = ['OWNER', 'ADMIN', 'AGENT'];

export function ownsFlowWorkspace(session: FlowSession) {
  return session.member.ownsFlowWorkspace !== false;
}

// Older deployments may create members after the migration backfill. Their
// personal space is provisioned on first use without changing credential owners.
export async function ensureFlowWorkspace(tx: Prisma.TransactionClient, ownerId: string) {
  const space = await tx.flowWorkspace.upsert({ where: { id: ownerId }, create: { id: ownerId, name: 'Mi espacio' }, update: {} });
  await tx.flowWorkspaceMembership.upsert({
    where: { workspaceId_memberId: { workspaceId: ownerId, memberId: ownerId } },
    create: { workspaceId: ownerId, memberId: ownerId, role: 'OWNER' }, update: {},
  });
  return space;
}

export async function getFlowWorkspaces(session: FlowSession): Promise<FlowWorkspaceOption[]> {
  const owner = ownsFlowWorkspace(session);
  const review = Boolean(session.member.reviewExpiresAt);
  const [personal, memberships] = await Promise.all([
    owner ? portalDb.flowWorkspace.findUnique({ where: { id: session.memberId }, select: { name: true } }) : null,
    review ? [] : portalDb.flowWorkspaceMembership.findMany({
      where: { memberId: session.memberId, workspaceId: { not: session.memberId }, workspace: { owner: { disabled: false, ownsFlowWorkspace: true, reviewExpiresAt: null } } },
      select: { role: true, workspace: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'asc' },
    }),
  ]);
  const options: FlowWorkspaceOption[] = owner ? [{ workspaceId: session.memberId, ownerId: session.memberId, name: personal?.name || (review ? 'Espacio de revisión' : 'Mi espacio'), role: 'OWNER' }] : [];
  return options.concat(memberships.map(({ role, workspace }) => ({ workspaceId: workspace.id, ownerId: workspace.id, name: workspace.name, role })));
}

export async function getFlowWorkspaceContext(session: FlowSession): Promise<FlowWorkspaceContext | null> {
  const selected = (await cookies()).get(COOKIE)?.value;
  const options = await getFlowWorkspaces(session);
  const choice = options.find(option => option.workspaceId === selected) ?? options[0];
  if (!choice) return null;
  return { ...choice, session, actorId: session.memberId, isOwner: choice.ownerId === session.memberId && choice.role === 'OWNER', review: Boolean(session.member.reviewExpiresAt), canManage: FLOW_WORKSPACE_MANAGERS.includes(choice.role), canReply: FLOW_WORKSPACE_AGENTS.includes(choice.role) };
}

export async function requireFlowWorkspace(): Promise<FlowWorkspaceContext> {
  const session = await requirePortal();
  const context = await getFlowWorkspaceContext(session);
  if (!context) redirect('/portal/team/no-access');
  return context;
}

// Legacy connection management still belongs to the immutable token owner. If
// a shared workspace is selected, do not dispatch a stale owner-side action.
export async function personalFlowWorkspace(session: FlowSession): Promise<boolean> {
  if (!ownsFlowWorkspace(session)) return false;
  const selected = (await cookies()).get(COOKIE)?.value;
  if (!selected || selected === session.memberId || session.member.reviewExpiresAt) return true;
  const membership = await portalDb.flowWorkspaceMembership.findFirst({ where: { workspaceId: selected, memberId: session.memberId, workspace: { owner: { disabled: false, ownsFlowWorkspace: true, reviewExpiresAt: null } } }, select: { memberId: true } });
  return !membership;
}

export async function requirePersonalFlowWorkspace(): Promise<FlowSession> {
  const session = await requirePortal();
  if (!await personalFlowWorkspace(session)) redirect('/portal/instagram?view=team');
  return session;
}

export async function selectFlowWorkspace(workspaceId: string, session?: FlowSession) {
  if (session) {
    await portalDb.portalSession.updateMany({ where: { tokenHash: session.tokenHash, memberId: session.memberId }, data: { oauthStateHash: null, oauthExpiresAt: null } });
  }
  const jar = await cookies();
  jar.set(COOKIE, workspaceId, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 86400 });
}

// Re-check access in the mutation transaction. Lock owner and actor rows in a
// stable order, followed by the membership, so team removal serializes with writes.
export async function authorizeFlowWorkspace(tx: Prisma.TransactionClient, context: FlowWorkspaceContext, roles: readonly FlowWorkspaceRole[] | ReadonlySet<FlowWorkspaceRole>): Promise<boolean> {
  const allowed = Array.isArray(roles) ? roles.includes(context.role) : (roles as ReadonlySet<FlowWorkspaceRole>).has(context.role);
  if (!allowed || context.workspaceId !== context.ownerId || context.actorId !== context.session.memberId) return false;
  const ids = [...new Set([context.actorId, context.ownerId])].sort();
  for (const id of ids) {
    const active = await tx.portalMember.updateMany({
      where: {
        id, disabled: false,
        ...(id === context.ownerId ? { ownsFlowWorkspace: true } : {}),
        ...(context.review && id === context.actorId && context.isOwner ? { reviewTokenHash: { not: null }, reviewExpiresAt: { gt: new Date() } } : { reviewExpiresAt: null }),
      }, data: { loginAttempts: { increment: 0 } },
    });
    if (!active.count) return false;
  }
  const session = await tx.portalSession.findFirst({ where: { tokenHash: context.session.tokenHash, memberId: context.actorId, expiresAt: { gt: new Date() } }, select: { tokenHash: true } });
  if (!session) return false;
  if (context.isOwner) return context.role === 'OWNER' && context.actorId === context.ownerId;
  if (context.role === 'OWNER') return false;
  const membership = await tx.flowWorkspaceMembership.updateMany({ where: { workspaceId: context.workspaceId, memberId: context.actorId, role: context.role }, data: { role: context.role } });
  return membership.count === 1;
}
