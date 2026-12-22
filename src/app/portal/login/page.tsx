'use client';

import Link from 'next/link';
import { ArrowRight, LoaderCircle } from 'lucide-react';
import { useActionState, useState } from 'react';
import { FlowAuthShell, flowError, flowInput, flowPrimaryButton, flowTextLink } from '../auth-shell';
import { portalLogin } from './actions';

export default function Login() {
  const [invite, setInvite] = useState(false);
  const [state, action, pending] = useActionState(portalLogin, { error: '' });

  return <FlowAuthShell
    title={invite ? 'Activá tu cuenta' : 'Bienvenido a Flow'}
    description={invite ? 'Ingresá los datos de tu invitación para activar tu acceso.' : 'Ingresá al espacio de automatización de tu negocio.'}
  >
    <form action={action} className="space-y-5">
      <label className="block text-sm font-medium text-[#293b3c]">
        Correo electrónico
        <input className={flowInput} name="email" type="email" autoComplete="email" placeholder="nombre@empresa.com" maxLength={254} required />
      </label>
      {invite && <label className="block text-sm font-medium text-[#293b3c]">
        Código de invitación
        <input className={flowInput} name="code" autoComplete="off" spellCheck={false} required minLength={64} maxLength={64} />
      </label>}
      <label className="block text-sm font-medium text-[#293b3c]">
        {invite ? 'Elegí tu contraseña de SmartBrew' : 'Contraseña'}
        <input className={flowInput} name="password" type="password" minLength={12} maxLength={128} autoComplete={invite ? 'new-password' : 'current-password'} required aria-describedby="password-hint" />
      </label>
      <p className="text-xs leading-relaxed text-[#526264]" id="password-hint">
        {invite ? 'Usá al menos 12 caracteres y una contraseña propia para SmartBrew Flow.' : 'Usá tus credenciales de SmartBrew Flow.'}
      </p>
      {state.error && <p role="alert" className={flowError}>{state.error}</p>}
      <button type="submit" disabled={pending} className={flowPrimaryButton}>
        {pending ? <LoaderCircle className="animate-spin" size={18} aria-hidden="true" /> : null}
        {pending ? 'Procesando…' : invite ? 'Activar acceso' : 'Entrar a Flow'}
        {!pending && <ArrowRight size={18} aria-hidden="true" />}
      </button>
    </form>
    <div className="mt-6 space-y-4 border-t border-[#dce5e3] pt-5 text-center">
      {invite ? <button type="button" disabled={pending} className={flowTextLink} onClick={() => setInvite(false)}>Volver a iniciar sesión</button> : <p className="text-sm text-[#526264]">¿Todavía no tenés cuenta? <Link href="/portal/signup" className={flowTextLink}>Creá tu cuenta</Link></p>}
      {!invite && <button type="button" disabled={pending} className="rounded text-xs text-[#526264] underline-offset-4 hover:text-[#086b73] hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#086b73]" onClick={() => setInvite(true)}>Activar una invitación con código</button>}
    </div>
  </FlowAuthShell>;
}
