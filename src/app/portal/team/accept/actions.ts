'use server';

import * as argon2 from 'argon2';
import { redirect } from 'next/navigation';
import { portalDb, portalSession, startPortalSession } from '@/lib/portal';
import { hashSecret } from '@/lib/portal-crypto';
import { selectFlowWorkspace } from '@/lib/flow-workspace';
import type { FlowWorkspaceRole } from '@prisma/client';

export type InvitationPreview = { workspace: string; email: string; role: FlowWorkspaceRole; mode: 'new' | 'login' | 'accept' | 'unavailable' };
const tokenPattern = /^[a-f0-9]{64}$/;

export async function inspectTeamInvitation(token: string): Promise<InvitationPreview | null> {
  if (!tokenPattern.test(token)) return null;
  const invitation = await portalDb.flowWorkspaceInvitation.findFirst({
    where: { tokenHash: hashSecret(token), expiresAt: { gt: new Date() }, role: { not: 'OWNER' }, workspace: { owner: { disabled: false, ownsFlowWorkspace: true, reviewExpiresAt: null } } },
    select: { email: true, role: true, workspace: { select: { name: true } } },
  });
  if (!invitation) return null;
  const [session, member] = await Promise.all([
    portalSession(),
    portalDb.portalMember.findUnique({ where: { email: invitation.email }, select: { id: true, disabled: true, reviewExpiresAt: true, passwordHash: true } }),
  ]);
  const mode = member?.disabled || member?.reviewExpiresAt ? 'unavailable' : member ? (session?.memberId === member.id && !session.member.reviewExpiresAt ? 'accept' : 'login') : session ? 'login' : 'new';
  return { workspace: invitation.workspace.name, email: invitation.email, role: invitation.role, mode };
}

export async function acceptTeamInvitation(_state: { error: string }, form: FormData) {
  const token = String(form.get('token') || '');
  const password = String(form.get('password') || '');
  const invalid = { error: 'La invitación venció, ya se usó o no tenés acceso con este correo.' };
  if (!tokenPattern.test(token)) return invalid;
  const invitation = await portalDb.flowWorkspaceInvitation.findUnique({ where: { tokenHash: hashSecret(token) } });
  if (!invitation || invitation.role === 'OWNER' || invitation.expiresAt <= new Date()) return invalid;
  const session = await portalSession();
  const existing = await portalDb.portalMember.findUnique({ where: { email: invitation.email } });
  if (existing && (!session || session.memberId !== existing.id || existing.disabled || existing.reviewExpiresAt || !existing.passwordHash)) return { error: 'Ingresá con la cuenta invitada antes de aceptar el acceso.' };
  if (!existing && (session || password.length < 12 || password.length > 128)) return { error: 'Cerrá cualquier sesión abierta y elegí una contraseña de entre 12 y 128 caracteres.' };
  const passwordHash = existing ? null : await argon2.hash(password);
  let memberId: string;
  try {
    memberId = await portalDb.$transaction(async tx => {
      for (const id of [...new Set([invitation.workspaceId, ...(existing ? [existing.id] : [])])].sort()) {
        const active = await tx.portalMember.updateMany({ where: { id, disabled: false, reviewExpiresAt: null, ...(id === invitation.workspaceId ? { ownsFlowWorkspace: true } : {}) }, data: { loginAttempts: { increment: 0 } } });
        if (active.count !== 1) throw new Error('Inactive member');
      }
      if (existing && (!session || !await tx.portalSession.findFirst({ where: { tokenHash: session.tokenHash, memberId: existing.id, expiresAt: { gt: new Date() } }, select: { tokenHash: true } }))) throw new Error('Session expired');
      const removed = await tx.flowWorkspaceInvitation.deleteMany({ where: { workspaceId: invitation.workspaceId, email: invitation.email, tokenHash: invitation.tokenHash, role: invitation.role, expiresAt: { gt: new Date() } } });
      if (!removed.count) throw new Error('Invitation consumed');
      // Only new identities get a password. A pending owner invitation or existing
      // login must be fulfilled by its original authentication flow.
      const member = existing ?? await tx.portalMember.create({ data: { email: invitation.email, passwordHash, ownsFlowWorkspace: false } });
      if (member.id === invitation.workspaceId) throw new Error('Already owner');
      await tx.flowWorkspaceMembership.upsert({ where: { workspaceId_memberId: { workspaceId: invitation.workspaceId, memberId: member.id } }, create: { workspaceId: invitation.workspaceId, memberId: member.id, role: invitation.role }, update: {} });
      return member.id;
    });
  } catch { return invalid; }
  if (!session) await startPortalSession(memberId);
  await selectFlowWorkspace(invitation.workspaceId, session ?? undefined);
  redirect('/portal/instagram');
}
