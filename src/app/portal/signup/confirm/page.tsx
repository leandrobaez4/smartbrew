'use client';

import Link from 'next/link';
import { ArrowRight, CircleAlert, CircleCheck, LoaderCircle } from 'lucide-react';
import { useActionState, useEffect, useState } from 'react';
import { FlowAuthShell, flowError, flowInput, flowPrimaryButton, flowTextLink } from '../../auth-shell';
import { confirmSignup, inspectSignup } from '../actions';

export default function ConfirmSignup() {
  const [token, setToken] = useState('');
  const [status, setStatus] = useState<'checking' | 'valid' | 'invalid' | 'failed'>('checking');
  const [state, action, pending] = useActionState(confirmSignup, { error: '' });

  useEffect(() => {
    let active = true;
    const value = new URLSearchParams(window.location.hash.slice(1)).get('token') || '';
    inspectSignup(value).then(valid => {
      if (!active) return;
      setToken(valid ? value : '');
      setStatus(valid ? 'valid' : 'invalid');
    }).catch(() => { if (active) setStatus('failed'); });
    return () => { active = false; };
  }, []);

  return <FlowAuthShell title="Confirmá tu cuenta" description="Completá tu registro de SmartBrew Flow y conectá Instagram desde tu espacio de trabajo.">
    {status === 'checking' && <div role="status" className="flex items-center gap-3 rounded-xl border border-[#b7e6e8] bg-[#e5f8f8] p-5 text-sm text-[#405354]"><LoaderCircle className="shrink-0 animate-spin text-[#086b73]" size={22} aria-hidden="true"/> Validando enlace…</div>}
    {status === 'invalid' && <div className="space-y-4"><div role="alert" className={`flex items-start gap-3 ${flowError}`}><CircleAlert className="mt-0.5 shrink-0" size={20} aria-hidden="true"/><p>El enlace de confirmación no es válido, venció o ya fue utilizado.</p></div><Link href="/portal/signup" className={flowPrimaryButton}>Solicitar un enlace nuevo <ArrowRight size={18} aria-hidden="true"/></Link></div>}
    {status === 'failed' && <div className="space-y-4"><p role="alert" className={flowError}>No pudimos validar el enlace. Volvé a intentarlo.</p><button type="button" className={flowPrimaryButton} onClick={() => window.location.reload()}>Intentar nuevamente</button></div>}
    {status === 'valid' && <form action={action} className="space-y-5">
      <div role="status" className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-relaxed text-emerald-800"><CircleCheck className="mt-0.5 shrink-0" size={20} aria-hidden="true"/> El enlace es válido. Elegí tu contraseña para terminar.</div>
      <input type="hidden" name="token" value={token}/>
      <label className="block text-sm font-medium text-[#293b3c]">Contraseña de SmartBrew Flow
        <input className={flowInput} name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required disabled={pending} aria-describedby="password-hint"/>
      </label>
      <p className="text-xs leading-relaxed text-[#526264]" id="password-hint">Usá al menos 12 caracteres y una contraseña propia para Flow.</p>
      {state.error && <p role="alert" className={flowError}>{state.error}</p>}
      <button type="submit" disabled={pending} className={flowPrimaryButton}>{pending ? <><LoaderCircle className="animate-spin" size={18} aria-hidden="true"/> Confirmando…</> : <>Confirmar y entrar <ArrowRight size={18} aria-hidden="true"/></>}</button>
      {state.error && <Link href="/portal/signup" className={`${flowTextLink} block text-center`}>Solicitar un enlace nuevo</Link>}
    </form>}
    <p className="mt-6 border-t border-[#dce5e3] pt-5 text-center text-sm text-[#526264]">¿Ya tenés cuenta? <Link href="/portal/login" className={flowTextLink}>Iniciá sesión</Link></p>
  </FlowAuthShell>;
}
