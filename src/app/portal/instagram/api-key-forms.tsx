'use client';

import { useActionState, useState } from 'react';
import { Copy, KeyRound } from 'lucide-react';
import { createFlowApiKey, revokeFlowApiKey, type ApiKeyState } from './api-key-actions';

const input = 'w-full rounded-lg border border-white/10 bg-[#10111b] px-3 py-2 text-sm text-white';
const button = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/5 px-4 py-2 text-sm font-medium transition hover:bg-white/10 disabled:opacity-50';
const initial: ApiKeyState = { message: '' };
type Props = { workspaceId: string; connectionId: string };

function ScopeFields() {
  return <fieldset className="space-y-2"><legend className="mb-2 text-sm font-medium text-slate-200">Permisos de lectura</legend>
    {[['CONTACTS', 'Contactos y campos personalizados'], ['CATALOG', 'Productos del catálogo'], ['ANALYTICS', 'Métricas agregadas']].map(([value, label]) => <label key={value} className="flex items-center gap-2 text-sm text-slate-300"><input type="checkbox" name="scopes" value={value} className="size-4 accent-indigo-500"/>{label}</label>)}
  </fieldset>;
}

export function CreateApiKeyForm({ workspaceId, connectionId, authorizationAt }: Props & { authorizationAt: string }) {
  const [state, action, pending] = useActionState(createFlowApiKey, initial);
  const [hiddenToken, setHiddenToken] = useState('');
  const [copiedToken, setCopiedToken] = useState('');
  const token = state.token && state.token !== hiddenToken ? state.token : null;
  async function copyToken() {
    if (!token) return;
    try { await navigator.clipboard.writeText(token); setCopiedToken(token); } catch { setCopiedToken(''); }
  }
  return <form action={action} className="space-y-4 rounded-xl border border-white/8 bg-[#121420] p-4">
    <input type="hidden" name="workspaceId" value={workspaceId}/><input type="hidden" name="connectionId" value={connectionId}/><input type="hidden" name="authorizationAt" value={authorizationAt}/>
    <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-sm font-medium text-slate-200"><span>Nombre de la clave</span><input className={input} name="name" required maxLength={80} placeholder="Ej. CRM de ventas"/></label>
    <label className="space-y-1 text-sm font-medium text-slate-200"><span>Vigencia</span><select className={input} name="days" defaultValue="30"><option value="7">7 días</option><option value="30">30 días</option><option value="90">90 días</option></select></label></div>
    <ScopeFields/>
    <button disabled={pending} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"><KeyRound size={16}/>{pending ? 'Creando…' : 'Crear clave API'}</button>
    {state.message && <p role="status" className={`text-sm ${state.success ? 'text-emerald-300' : 'text-amber-200'}`}>{state.message}</p>}
    {token && <div className="space-y-2 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3"><label className="block text-sm font-medium text-emerald-200" htmlFor="new-flow-api-token">Clave de acceso</label><input id="new-flow-api-token" readOnly value={token} className={`${input} font-mono`} autoComplete="off" spellCheck={false}/><div className="flex flex-wrap gap-2"><button type="button" className={button} onClick={copyToken}><Copy size={16}/>{copiedToken === token ? 'Copiada' : 'Copiar clave'}</button><button type="button" className={button} onClick={() => setHiddenToken(token)}>Ocultar clave</button></div></div>}
  </form>;
}

export function RevokeApiKeyForm({ workspaceId, connectionId, keyId }: Props & { keyId: string }) {
  const [state, action, pending] = useActionState(revokeFlowApiKey, initial);
  return <form action={action} className="space-y-2"><input type="hidden" name="workspaceId" value={workspaceId}/><input type="hidden" name="connectionId" value={connectionId}/><input type="hidden" name="keyId" value={keyId}/><button disabled={pending || state.success} className="rounded-lg border border-rose-500/20 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/10 disabled:opacity-50">{pending ? 'Revocando…' : 'Revocar'}</button>{state.message && <p role="status" className="text-xs text-slate-300">{state.message}</p>}</form>;
}
