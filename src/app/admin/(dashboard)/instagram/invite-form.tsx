'use client';
import { useActionState } from 'react';
import { inviteMember } from './actions';
export default function InviteForm({ portalOrigin }: { portalOrigin: string }) {
  const [state, action, pending] = useActionState(inviteMember, { message: '' });
  return <form action={action} className="space-y-3 rounded-xl border p-5">
    <label className="block">Correo del invitado<input required type="email" name="email" className="block rounded border p-2 bg-transparent w-full" /></label>
    <p className="text-sm">Si el correo tiene una invitación pendiente, enviaremos un código nuevo y el anterior dejará de funcionar.</p>
    <p className="text-sm">Si fue revocado, se podrá invitar nuevamente: deberá elegir una contraseña nueva y volver a conectar Instagram.</p>
    <button disabled={pending} className="rounded bg-cyan-700 text-white px-4 py-2">{pending ? 'Enviando…' : 'Enviar invitación por email'}</button>
    <p role="status">{state.message}</p>
    {state.code && <div><p>Compartí este enlace únicamente con el invitado:</p><a className="underline break-all" href={`${portalOrigin}/portal/activate#token=${encodeURIComponent(state.code)}`}>Abrir enlace privado de activación</a></div>}
  </form>;
}
