'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { portalDb, requirePortal } from '@/lib/portal';
import { authorizeFlowWorkspace, ensureFlowWorkspace, getFlowWorkspaces, requireFlowWorkspace, selectFlowWorkspace } from '@/lib/flow-workspace';
import { hashSecret, randomSecret } from '@/lib/portal-crypto';
import { portalEmailConfig } from '@/lib/portal-email';

export type WorkspaceFormState = { message: string; success?: boolean };
const roleSchema = z.enum(['ADMIN', 'EDITOR', 'AGENT', 'VIEWER']);
const teamManagers = ['OWNER', 'ADMIN'] as const;

export async function switchWorkspace(form: FormData) {
  const session = await requirePortal();
  const id = String(form.get('workspaceId') || '');
  if (!id || id.length > 128) return;
  if (!(await getFlowWorkspaces(session)).some(space => space.workspaceId === id)) return;
  await selectFlowWorkspace(id, session);
  redirect('/portal/instagram');
}

export async function renameWorkspace(_state: WorkspaceFormState, form: FormData): Promise<WorkspaceFormState> {
  const context = await requireFlowWorkspace();
  const name = String(form.get('name') || '').trim();
  if (context.review || context.workspaceId !== form.get('workspaceId') || !name || name.length > 100) return { message: 'Revisá el nombre del espacio.' };
  const saved = await portalDb.$transaction(async tx => {
    if (!await authorizeFlowWorkspace(tx, context, teamManagers)) return false;
    await ensureFlowWorkspace(tx, context.ownerId);
    await tx.flowWorkspace.update({ where: { id: context.workspaceId }, data: { name } });
    return true;
  });
  if (!saved) return { message: 'No tenés permiso para modificar este espacio.' };
  revalidatePath('/portal/instagram');
  return { message: 'Nombre actualizado.', success: true };
}

export async function inviteWorkspaceMember(_state: WorkspaceFormState, form: FormData): Promise<WorkspaceFormState> {
  const context = await requireFlowWorkspace();
  const email = z.string().email().max(254).safeParse(String(form.get('email') || '').trim().toLowerCase());
  const role = roleSchema.safeParse(form.get('role'));
  if (context.review || context.workspaceId !== form.get('workspaceId') || !email.success || !role.success) return { message: 'Revisá el correo y el rol.' };
  if (context.role !== 'OWNER' && role.data === 'ADMIN') return { message: 'Solo el propietario puede nombrar administradores.' };
  let config: ReturnType<typeof portalEmailConfig>;
  try { config = portalEmailConfig(); } catch { return { message: 'El correo de invitaciones de Flow aún no está configurado. Avisá al administrador.' }; }
  const token = randomSecret();
  const tokenHash = hashSecret(token);
  const result = await portalDb.$transaction(async tx => {
    if (!await authorizeFlowWorkspace(tx, context, teamManagers)) return 'denied';
    const member = await tx.portalMember.findUnique({ where: { email: email.data }, select: { id: true, reviewExpiresAt: true, disabled: true } });
    if (member?.id === context.ownerId || member?.reviewExpiresAt || member?.disabled) return 'unavailable';
    if (member && await tx.flowWorkspaceMembership.findUnique({ where: { workspaceId_memberId: { workspaceId: context.workspaceId, memberId: member.id } } })) return 'exists';
    await ensureFlowWorkspace(tx, context.ownerId);
    const previous = await tx.flowWorkspaceInvitation.findUnique({ where: { workspaceId_email: { workspaceId: context.workspaceId, email: email.data } }, select: { role: true, expiresAt: true } });
    if (context.role !== 'OWNER' && previous?.role === 'ADMIN' && previous.expiresAt > new Date()) return 'denied';
    const invite = { role: role.data, tokenHash, expiresAt: new Date(Date.now() + 7 * 86400000) };
    await tx.flowWorkspaceInvitation.upsert({ where: { workspaceId_email: { workspaceId: context.workspaceId, email: email.data } }, create: { ...invite, workspaceId: context.workspaceId, email: email.data }, update: invite });
    return member ? 'existing' : 'new';
  });
  if (result !== 'new' && result !== 'existing') return { message: result === 'exists' ? 'El usuario ya forma parte del espacio.' : 'No se pudo crear el acceso para ese correo.' };
  revalidatePath('/portal/instagram');
  // Tenant administrators can invite but cannot mint a credential for an email
  // address they do not control. Send the bearer token to the recipient only.
  const link = `${new URL(config.loginUrl).origin}/portal/team/accept#token=${token}`;
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Bearer ${config.key}`, 'Content-Type': 'application/json', 'Idempotency-Key': `flow-team-invite/${tokenHash}` },
      body: JSON.stringify({ from: config.from, to: [email.data], subject: 'Tu invitación a un equipo de SmartBrew Flow', text: `Te invitaron a un espacio de trabajo de SmartBrew Flow.\n\nActivá tu cuenta:\n${link}\n\nEl enlace vence en 7 días y solo se usa una vez. Si no esperabas esta invitación, ignorá este mensaje.` }),
    });
    const data = await response.json();
    if (!response.ok || typeof data.id !== 'string' || !data.id) throw new Error('Mail delivery unconfirmed');
    return { message: 'El correo de invitación fue aceptado para envío. El destinatario podrá aceptar el acceso desde ese enlace.', success: true };
  } catch { return { message: 'No se confirmó el envío de la invitación. Generá otra invitación cuando esté disponible el correo de Flow.' }; }
}

export async function revokeWorkspaceInvitation(_state: WorkspaceFormState, form: FormData): Promise<WorkspaceFormState> {
  const context = await requireFlowWorkspace();
  const email = String(form.get('email') || '');
  if (context.review || context.workspaceId !== form.get('workspaceId') || !email || email.length > 254) return { message: 'Invitación inválida.' };
  const count = await portalDb.$transaction(async tx => {
    if (!await authorizeFlowWorkspace(tx, context, teamManagers)) return 0;
    const removed = await tx.flowWorkspaceInvitation.deleteMany({ where: { workspaceId: context.workspaceId, email, ...(context.role !== 'OWNER' ? { role: { not: 'ADMIN' } } : {}) } });
    return removed.count;
  });
  if (!count) return { message: 'No pudimos revocar la invitación.' };
  revalidatePath('/portal/instagram');
  return { message: 'Invitación revocada.', success: true };
}

export async function changeWorkspaceMember(_state: WorkspaceFormState, form: FormData): Promise<WorkspaceFormState> {
  const context = await requireFlowWorkspace();
  const memberId = String(form.get('memberId') || '');
  const operation = String(form.get('operation') || '');
  const role = roleSchema.safeParse(form.get('role'));
  if (context.review || context.workspaceId !== form.get('workspaceId') || !memberId || memberId.length > 128 || memberId === context.ownerId || memberId === context.actorId || (operation !== 'remove' && (operation !== 'role' || !role.success))) return { message: 'Acción inválida.' };
  if (context.role !== 'OWNER' && role.success && role.data === 'ADMIN') return { message: 'Solo el propietario puede nombrar administradores.' };
  const changed = await portalDb.$transaction(async tx => {
    if (!await authorizeFlowWorkspace(tx, context, teamManagers)) return 0;
    const where = { workspaceId: context.workspaceId, memberId, role: { notIn: context.role === 'OWNER' ? ['OWNER' as const] : ['OWNER' as const, 'ADMIN' as const] } };
    const result = operation === 'remove'
      ? await tx.flowWorkspaceMembership.deleteMany({ where })
      : role.success ? await tx.flowWorkspaceMembership.updateMany({ where, data: { role: role.data } }) : { count: 0 };
    if (result.count && (operation === 'remove' || (role.success && !['ADMIN', 'AGENT'].includes(role.data)))) {
      await tx.flowContact.updateMany({ where: { assignedMemberId: memberId, connection: { memberId: context.ownerId } }, data: { assignedMemberId: null } });
    }
    if (result.count && (operation === 'remove' || (role.success && role.data !== 'ADMIN'))) {
      await tx.flowApiKey.updateMany({ where: { createdById: memberId, connection: { memberId: context.ownerId }, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    return result.count;
  });
  if (!changed) return { message: 'No pudimos actualizar al colaborador.' };
  revalidatePath('/portal/instagram');
  return { message: operation === 'remove' ? 'Acceso revocado.' : 'Rol actualizado.', success: true };
}
