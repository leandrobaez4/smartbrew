'use client';
import { useActionState } from 'react';
import type { FlowWorkspaceRole } from '@/lib/flow-workspace';
import { changeWorkspaceMember, inviteWorkspaceMember, renameWorkspace, revokeWorkspaceInvitation, type WorkspaceFormState } from './workspace-actions';

const input = 'min-w-0 rounded-xl border border-white/10 bg-[#10111b] px-3 py-2 text-sm text-slate-100';
const button = 'rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50';
const secondary = 'rounded-xl border border-white/10 px-3 py-2 text-sm text-slate-300 hover:bg-white/5 disabled:opacity-50';
const labels = { ADMIN: 'Administrador', EDITOR: 'Editor', AGENT: 'Agente', VIEWER: 'Lector' } as const;
function Roles({ role = 'AGENT', allowAdmin }: { role?: FlowWorkspaceRole; allowAdmin: boolean }) { return <select name="role" aria-label="Rol" defaultValue={role} className={input}>{(Object.entries(labels) as [keyof typeof labels, string][]).filter(([value]) => allowAdmin || value !== 'ADMIN').map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>; }
function Feedback({ state }: { state: WorkspaceFormState }) { return state.message ? <p role={state.success ? 'status' : 'alert'} className={`text-sm ${state.success ? 'text-emerald-300' : 'text-amber-200'}`}>{state.message}</p> : null; }

export function RenameWorkspaceForm({ workspaceId, name }: { workspaceId: string; name: string }) {
  const [state, action, pending] = useActionState(renameWorkspace, { message: '' });
  return <form action={action} className="space-y-3"><input type="hidden" name="workspaceId" value={workspaceId} /><label className="block text-sm font-medium text-slate-200" htmlFor="workspace-name">Nombre del espacio</label><div className="flex flex-wrap gap-2"><input id="workspace-name" name="name" defaultValue={name} required maxLength={100} className={`${input} flex-1`} /><button className={button} disabled={pending}>{pending ? 'Guardando…' : 'Guardar nombre'}</button></div><Feedback state={state} /></form>;
}
export function InviteWorkspaceForm({ workspaceId, allowAdmin }: { workspaceId: string; allowAdmin: boolean }) {
  const [state, action, pending] = useActionState(inviteWorkspaceMember, { message: '' });
  return <form action={action} className="space-y-3"><input type="hidden" name="workspaceId" value={workspaceId} /><div className="flex flex-wrap items-end gap-3"><label className="grid min-w-[12rem] flex-1 gap-2 text-sm text-slate-200">Correo electrónico<input name="email" type="email" required maxLength={254} className={input} placeholder="persona@negocio.com" /></label><label className="grid gap-2 text-sm text-slate-200">Rol<Roles allowAdmin={allowAdmin} /></label><button className={button} disabled={pending}>{pending ? 'Creando…' : 'Crear invitación'}</button></div><Feedback state={state} /></form>;
}
export function WorkspaceMemberForm({ workspaceId, memberId, role, allowAdmin }: { workspaceId: string; memberId: string; role: FlowWorkspaceRole; allowAdmin: boolean }) {
  const [state, action, pending] = useActionState(changeWorkspaceMember, { message: '' });
  return <form action={action} className="space-y-2"><input type="hidden" name="workspaceId" value={workspaceId} /><input type="hidden" name="memberId" value={memberId} /><div className="flex flex-wrap gap-2"><Roles role={role} allowAdmin={allowAdmin} /><button name="operation" value="role" className={secondary} disabled={pending}>Guardar rol</button><button name="operation" value="remove" className="rounded-xl border border-red-400/20 px-3 py-2 text-sm text-red-300 hover:bg-red-500/10 disabled:opacity-50" disabled={pending} onClick={event => { if (!window.confirm('¿Revocar el acceso de este colaborador al espacio?')) event.preventDefault(); }}>Revocar acceso</button></div><Feedback state={state} /></form>;
}
export function WorkspaceInvitationForm({ workspaceId, email }: { workspaceId: string; email: string }) {
  const [state, action, pending] = useActionState(revokeWorkspaceInvitation, { message: '' });
  return <form action={action}><input type="hidden" name="workspaceId" value={workspaceId} /><input type="hidden" name="email" value={email} /><button className={secondary} disabled={pending}>Revocar invitación</button><Feedback state={state} /></form>;
}
