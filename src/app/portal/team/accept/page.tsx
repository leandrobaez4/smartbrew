'use client';

import { ArrowRight, LoaderCircle } from 'lucide-react';
import { useActionState, useEffect, useState } from 'react';
import Link from 'next/link';
import { FlowAuthShell, flowError, flowInput, flowPrimaryButton, flowTextLink } from '../../auth-shell';
import { logoutPortal } from '../../instagram/actions';
import { acceptTeamInvitation, inspectTeamInvitation, type InvitationPreview } from './actions';

export default function AcceptTeamInvitation() {
  const [token, setToken] = useState('');
  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [state, action, pending] = useActionState(acceptTeamInvitation, { error: '' });
  useEffect(() => {
    let active = true;
    const value = new URLSearchParams(window.location.hash.slice(1)).get('token') || '';
    inspectTeamInvitation(value).then(result => {
      if (!active) return;
      setToken(value);
      setPreview(result);
    }).catch(() => {}).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  return <FlowAuthShell title="Unite a tu equipo" description="Accedé a un espacio de trabajo de SmartBrew Flow con el rol que te asignaron.">
    {loading ? <p role="status" className="text-slate-400">Validando invitación…</p> : !preview || preview.mode === 'unavailable' ? <p role="alert" className={flowError}>La invitación no está disponible. Solicitá un enlace nuevo.</p> : <div className="space-y-5">
      <div className="rounded-xl border border-indigo-400/25 bg-indigo-500/10 p-4 text-sm text-slate-200"><p className="text-lg font-semibold">{preview.workspace}</p><p className="mt-1 break-all text-slate-400">{preview.email}</p></div>
      {preview.mode === 'login' ? <div className="space-y-3"><p className="text-sm leading-relaxed text-slate-300">Ingresá con la cuenta invitada en otra pestaña y volvé a abrir el enlace de invitación. Si hay otra sesión activa, cerrala primero.</p><a href="/portal/login" target="_blank" rel="noreferrer" className={flowPrimaryButton}>Iniciar sesión</a><form action={logoutPortal}><button className={flowTextLink}>Cerrar sesión actual</button></form></div> : <form action={action} className="space-y-5">
        <input type="hidden" name="token" value={token} />
        {preview.mode === 'new' && <label className="block text-sm font-medium text-slate-200">Elegí una contraseña de SmartBrew Flow<input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" className={flowInput} /></label>}
        {state.error && <p role="alert" className={flowError}>{state.error}</p>}
        <button className={flowPrimaryButton} disabled={pending}>{pending ? <><LoaderCircle className="animate-spin" size={18} aria-hidden="true" /> Preparando acceso…</> : <>Aceptar invitación <ArrowRight size={18} aria-hidden="true" /></>}</button>
      </form>}
    </div>}
    {!preview && !loading && <Link href="/portal/login" className={`${flowTextLink} mt-5 inline-block`}>Iniciar sesión</Link>}
  </FlowAuthShell>;
}
