import { Building2, Users } from 'lucide-react';
import type { FlowWorkspaceContext, FlowWorkspaceOption, FlowWorkspaceRole } from '@/lib/flow-workspace';
import { portalDb } from '@/lib/portal';
import { switchWorkspace } from './workspace-actions';
import { InviteWorkspaceForm, RenameWorkspaceForm, WorkspaceMemberForm, WorkspaceInvitationForm } from './workspace-forms';

export const workspaceRoleLabels: Record<FlowWorkspaceRole, string> = { OWNER: 'Propietario', ADMIN: 'Administrador', EDITOR: 'Editor', AGENT: 'Agente', VIEWER: 'Lector' };

export function WorkspaceSwitcher({ context, workspaces }: { context: FlowWorkspaceContext; workspaces: FlowWorkspaceOption[] }) {
  if (context.review) return null;
  return <div className="mx-4 mb-4 rounded-xl border border-white/8 bg-[#1b1d2a] p-3">
    <div className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-400"><Building2 className="size-4" /> Espacio de trabajo</div>
    {workspaces.length > 1 ? <form action={switchWorkspace} className="space-y-2">
      <label className="sr-only" htmlFor="flow-workspace">Seleccionar espacio de trabajo</label>
      <select id="flow-workspace" name="workspaceId" defaultValue={context.workspaceId} className="w-full rounded-lg border border-white/10 bg-[#10111b] px-2 py-2 text-sm text-slate-200">{workspaces.map(space => <option key={space.workspaceId} value={space.workspaceId}>{space.name} · {workspaceRoleLabels[space.role]}</option>)}</select>
      <button className="w-full rounded-lg border border-white/10 px-3 py-2 text-xs font-semibold text-indigo-200 hover:bg-white/5">Cambiar espacio</button>
    </form> : <><p className="truncate text-sm font-semibold text-white">{context.name}</p><p className="mt-1 text-xs text-slate-400">{workspaceRoleLabels[context.role]}</p></>}
  </div>;
}

const panel = 'min-w-0 space-y-4 rounded-2xl border border-white/8 bg-[#171925] p-5 sm:p-6';

export async function WorkspaceSettings({ context }: { context: FlowWorkspaceContext }) {
  const managesTeam = !context.review && ['OWNER', 'ADMIN'].includes(context.role);
  const space = await portalDb.flowWorkspace.findUnique({ where: { id: context.workspaceId }, select: { memberships: { where: { memberId: { not: context.ownerId }, member: { disabled: false } }, select: { role: true, memberId: true, member: { select: { email: true } } }, orderBy: { createdAt: 'asc' } }, ...(managesTeam ? { invitations: { where: { expiresAt: { gt: new Date() } }, select: { email: true, role: true, expiresAt: true }, orderBy: { createdAt: 'desc' as const } } } : {}), owner: { select: { email: true } } } });
  const ownerEmail = space?.owner.email ?? (context.isOwner ? context.session.member.email : 'Propietario');
  return <div className="space-y-6">
    <section className={panel}>
      <div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-xl bg-indigo-500/10 text-indigo-300"><Building2 className="size-5" /></span><div><h2 className="text-lg font-semibold text-white">{context.name}</h2><p className="text-sm text-slate-400">Tu rol: {workspaceRoleLabels[context.role]}</p></div></div>
      {managesTeam && <RenameWorkspaceForm workspaceId={context.workspaceId} name={context.name} />}
    </section>
    <section className={panel}>
      <div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-xl bg-indigo-500/10 text-indigo-300"><Users className="size-5" /></span><div><h2 className="text-lg font-semibold text-white">Equipo</h2><p className="text-sm text-slate-400">Los permisos se aplican a este espacio.</p></div></div>
      <div className="rounded-xl border border-white/8 bg-[#121420] p-4"><p className="break-all text-sm font-medium text-white">{ownerEmail}</p><p className="mt-1 text-xs text-indigo-300">Propietario</p></div>
      {space?.memberships.map(member => <div key={member.memberId} className="space-y-3 rounded-xl border border-white/8 bg-[#121420] p-4"><div><p className="break-all text-sm font-medium text-white">{member.member.email}</p><p className="mt-1 text-xs text-slate-400">{workspaceRoleLabels[member.role]}</p></div>{managesTeam && member.memberId !== context.actorId && (context.role === 'OWNER' || member.role !== 'ADMIN') && <WorkspaceMemberForm workspaceId={context.workspaceId} memberId={member.memberId} role={member.role} allowAdmin={context.isOwner} />}</div>)}
      {!(space?.memberships.length) && <p className="text-sm text-slate-400">Todavía no hay colaboradores en este espacio.</p>}
    </section>
    {managesTeam && <section className={panel}><h2 className="text-lg font-semibold text-white">Invitar a un colaborador</h2><p className="text-sm text-slate-400">Creá una invitación de un único uso para que otra persona acceda con su correo y el rol seleccionado. El destinatario recibe el enlace privado por email.</p><InviteWorkspaceForm workspaceId={context.workspaceId} allowAdmin={context.isOwner} />
      {!!space?.invitations.length && <div className="space-y-3 border-t border-white/8 pt-4"><h3 className="font-medium text-white">Invitaciones pendientes</h3>{space.invitations.map(invitation => <div className="space-y-2 rounded-xl bg-[#121420] p-3 text-sm" key={invitation.email}><p className="break-all font-medium">{invitation.email}</p><p className="text-slate-400">{workspaceRoleLabels[invitation.role]} · Vence el {invitation.expiresAt.toLocaleDateString('es-AR', { timeZone: 'UTC' })}</p>{(context.isOwner || invitation.role !== 'ADMIN') && <WorkspaceInvitationForm workspaceId={context.workspaceId} email={invitation.email} />}</div>)}</div>}
    </section>}
  </div>;
}
