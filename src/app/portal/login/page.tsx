'use client';

import { ArrowRight, LoaderCircle } from 'lucide-react';
import { useActionState, useState } from 'react';
import { FlowAuthShell, flowError, flowInput, flowPrimaryButton } from '../auth-shell';
import { portalLogin } from './actions';

export default function Login() {
  const [invite, setInvite] = useState(false);
  const [state, action, pending] = useActionState(portalLogin, { error: '' });
  const tabClass = (selected: boolean) =>
    `rounded-lg px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-indigo-400 ${selected ? 'bg-[#292e40] text-white shadow-sm' : 'text-slate-400 hover:text-slate-100'}`;

  return (
    <FlowAuthShell
      title={invite ? 'Activá tu cuenta' : 'Bienvenido a Flow'}
      description={invite ? 'Ingresá los datos de tu invitación para crear el acceso a tu negocio.' : 'Ingresá al espacio de automatización de tu negocio. El acceso se habilita por invitación.'}
    >
      <div className="mb-7 grid grid-cols-2 gap-1 rounded-xl bg-[#10131e] p-1">
        <button type="button" disabled={pending} aria-pressed={!invite} className={tabClass(!invite)} onClick={() => setInvite(false)}>Iniciar sesión</button>
        <button type="button" disabled={pending} aria-pressed={invite} className={tabClass(invite)} onClick={() => setInvite(true)}>Aceptar invitación</button>
      </div>
      <form action={action} className="space-y-5">
        <label className="block text-sm font-medium text-slate-200">
          Correo electrónico
          <input className={flowInput} name="email" type="email" autoComplete="email" placeholder="nombre@empresa.com" required />
        </label>
        {invite && (
          <label className="block text-sm font-medium text-slate-200">
            Código de invitación
            <input className={flowInput} name="code" autoComplete="off" spellCheck={false} required minLength={64} maxLength={64} />
          </label>
        )}
        <label className="block text-sm font-medium text-slate-200">
          {invite ? 'Elegí tu contraseña de SmartBrew' : 'Contraseña de SmartBrew'}
          <input className={flowInput} name="password" type="password" minLength={12} maxLength={128} autoComplete={invite ? 'new-password' : 'current-password'} required aria-describedby="password-hint" />
        </label>
        <p className="text-xs leading-relaxed text-slate-400" id="password-hint">
          {invite ? 'Usá al menos 12 caracteres y una contraseña propia para SmartBrew Flow.' : 'Usá tus credenciales de SmartBrew. Si perdiste el acceso, contactá al administrador.'}
        </p>
        {state.error && <p role="alert" className={flowError}>{state.error}</p>}
        <button disabled={pending} className={flowPrimaryButton}>
          {pending ? <LoaderCircle className="animate-spin" size={18} aria-hidden="true" /> : null}
          {pending ? 'Procesando…' : invite ? 'Activar acceso' : 'Entrar a Flow'}
          {!pending && <ArrowRight size={18} aria-hidden="true" />}
        </button>
      </form>
    </FlowAuthShell>
  );
}
