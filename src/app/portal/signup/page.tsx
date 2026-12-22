'use client';

import Link from 'next/link';
import { ArrowRight, LoaderCircle, MailCheck } from 'lucide-react';
import { useActionState } from 'react';
import { FlowAuthShell, flowError, flowInput, flowPrimaryButton, flowTextLink } from '../auth-shell';
import { portalSignup } from './actions';

export default function Signup() {
  const [state, action, pending] = useActionState(portalSignup, { error: '', success: false });

  return <FlowAuthShell title={state.success ? 'Revisá tu correo' : 'Creá tu cuenta'} description={state.success ? 'Si el correo puede registrarse, te enviaremos un enlace para confirmar y elegir tu contraseña.' : 'Creá el espacio de trabajo de tu negocio. Confirmá tu correo para empezar.'}>
    {state.success ? <div className="space-y-5"><div role="status" className="flex items-start gap-3 rounded-xl border border-[#b7e6e8] bg-[#e5f8f8] p-4 text-sm leading-relaxed text-[#086b73]"><MailCheck size={23} className="mt-0.5 shrink-0" aria-hidden="true"/><p>Revisá tu bandeja de entrada y el correo no deseado. El enlace vence en 30 minutos. Si ya tenés una cuenta, podés iniciar sesión.</p></div><Link href="/portal/login" className={flowPrimaryButton}>Ir a iniciar sesión <ArrowRight size={18} aria-hidden="true"/></Link><p className="text-center text-xs text-[#526264]">¿No recibiste el correo? Esperá un minuto y <button type="button" className={flowTextLink} onClick={() => window.location.reload()}>solicitá otro enlace</button>.</p></div> : <form action={action} className="space-y-5">
      <label className="block text-sm font-medium text-[#293b3c]">Nombre de tu negocio
        <input className={flowInput} name="workspaceName" type="text" autoComplete="organization" placeholder="Mi negocio" minLength={2} maxLength={80} required disabled={pending}/>
      </label>
      <label className="block text-sm font-medium text-[#293b3c]">Correo electrónico
        <input className={flowInput} name="email" type="email" autoComplete="email" placeholder="nombre@empresa.com" maxLength={254} required disabled={pending}/>
      </label>
      <p className="text-xs leading-relaxed text-[#526264]">Elegirás la contraseña después de confirmar tu correo electrónico.</p>
      {state.error && <p role="alert" className={flowError}>{state.error}</p>}
      <button type="submit" className={flowPrimaryButton} disabled={pending}>{pending ? <><LoaderCircle size={18} className="animate-spin" aria-hidden="true"/> Procesando…</> : <>Crear cuenta <ArrowRight size={18} aria-hidden="true"/></>}</button>
    </form>}
    {!state.success && <p className="mt-6 border-t border-[#dce5e3] pt-5 text-center text-sm text-[#526264]">¿Ya tenés cuenta? <Link href="/portal/login" className={flowTextLink}>Iniciá sesión</Link></p>}
  </FlowAuthShell>;
}
