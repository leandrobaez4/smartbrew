'use client';

import { ArrowRight, LoaderCircle, ShieldCheck } from 'lucide-react';
import { useActionState, useEffect, useRef, useState } from 'react';
import { FlowAuthShell, flowError, flowPrimaryButton } from '../auth-shell';
import { enterMetaReview } from './actions';

export default function MetaReviewPage() {
  const [token, setToken] = useState('');
  const loaded = useRef(false);
  const [state, action, pending] = useActionState(enterMetaReview, { error: '' });

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    setToken(new URLSearchParams(window.location.hash.slice(1)).get('token') || '');
    // Keep bearer credentials out of referrers, URLs sent to the server and history.
    window.history.replaceState(null, '', window.location.pathname);
  }, []);

  return (
    <FlowAuthShell title="Revisión de Meta" description="Acceso al espacio de pruebas de SmartBrew Flow para verificar las funciones de Instagram.">
      <div className="mb-6 flex items-start gap-3 rounded-xl border border-indigo-400/25 bg-indigo-500/10 p-4 text-sm leading-relaxed text-indigo-200">
        <ShieldCheck size={24} className="shrink-0" aria-hidden="true" />
        <div>
          <p className="font-semibold">Portal aislado de revisión</p>
          <p className="mt-1 text-slate-300">El espacio permite probar el proceso de conexión de Instagram y la automatización de mensajes y comentarios.</p>
        </div>
      </div>
      <form action={action} className="space-y-4">
        <input type="hidden" name="token" value={token} />
        {state.error && <p role="alert" className={flowError}>{state.error}</p>}
        <button disabled={pending || !token} className={flowPrimaryButton}>
          {pending && <LoaderCircle className="animate-spin" size={18} aria-hidden="true" />}
          {pending ? 'Validando…' : 'Entrar al portal de revisión'}
          {!pending && <ArrowRight size={18} aria-hidden="true" />}
        </button>
      </form>
      <p className="mt-5 text-xs leading-relaxed text-slate-400">Si recargaste esta página, abrí nuevamente el enlace completo de la invitación. El enlace tiene vencimiento y puede ser revocado.</p>
    </FlowAuthShell>
  );
}
