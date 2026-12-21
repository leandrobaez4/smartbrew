'use client';

import { ArrowRight, CircleAlert, CircleCheck, LoaderCircle } from 'lucide-react';
import { useActionState, useEffect, useState } from 'react';
import { FlowAuthShell, flowError, flowInput, flowPrimaryButton, flowTextLink } from '../auth-shell';
import { activateInvitation, inspectInvitation } from './actions';

export default function ActivateInvitation() {
  const [token, setToken] = useState('');
  const [status, setStatus] = useState<'checking' | 'valid' | 'invalid' | 'failed'>('checking');
  const [state, action, pending] = useActionState(activateInvitation, { error: '' });

  useEffect(() => {
    let active = true;
    const value = new URLSearchParams(window.location.hash.slice(1)).get('token') || '';
    inspectInvitation(value)
      .then(valid => {
        if (!active) return;
        setToken(value);
        setStatus(valid ? 'valid' : 'invalid');
      })
      .catch(() => { if (active) setStatus('failed'); });
    return () => { active = false; };
  }, []);

  return (
    <FlowAuthShell title="Activá tu acceso" description="Creá tu cuenta de SmartBrew Flow para empezar a automatizar las conversaciones de tu negocio.">
      {status === 'checking' && (
        <div role="status" className="flex items-center gap-3 rounded-xl border border-slate-700 bg-[#10131e] p-5 text-sm text-slate-300">
          <LoaderCircle className="shrink-0 animate-spin text-indigo-300" size={22} aria-hidden="true" /> Validando invitación…
        </div>
      )}
      {status === 'invalid' && (
        <div role="alert" className={`flex items-start gap-3 ${flowError}`}>
          <CircleAlert className="mt-0.5 shrink-0" size={20} aria-hidden="true" />
          <p>La invitación no es válida, venció o ya fue utilizada. Pedí un enlace nuevo al administrador.</p>
        </div>
      )}
      {status === 'failed' && (
        <div className="space-y-4">
          <div role="alert" className={flowError}>No pudimos validar la invitación. Volvé a intentarlo.</div>
          <button type="button" className={flowPrimaryButton} onClick={() => window.location.reload()}>Intentar nuevamente</button>
        </div>
      )}
      {status === 'valid' && (
        <form action={action} className="space-y-5">
          <div className="flex items-start gap-3 rounded-xl border border-emerald-400/25 bg-emerald-400/10 px-4 py-3 text-sm leading-relaxed text-emerald-200">
            <CircleCheck className="mt-0.5 shrink-0" size={20} aria-hidden="true" /> Tu invitación es válida.
          </div>
          <input type="hidden" name="token" value={token} />
          <label className="block text-sm font-medium text-slate-200">
            Nueva contraseña de SmartBrew
            <input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} className={flowInput} aria-describedby="password-hint" />
          </label>
          <p className="text-xs leading-relaxed text-slate-400" id="password-hint">Entre 12 y 128 caracteres. Elegí una contraseña propia para Flow. Después podrás conectar Instagram.</p>
          {state.error && <p role="alert" className={flowError}>{state.error}</p>}
          <button disabled={pending} className={flowPrimaryButton}>
            {pending && <LoaderCircle className="animate-spin" size={18} aria-hidden="true" />}
            {pending ? 'Activando…' : 'Activar acceso'}
            {!pending && <ArrowRight size={18} aria-hidden="true" />}
          </button>
        </form>
      )}
      <div className="mt-6 text-center">
        <a href="/portal/login" className={flowTextLink}>Ya tengo acceso. Iniciar sesión</a>
      </div>
    </FlowAuthShell>
  );
}
