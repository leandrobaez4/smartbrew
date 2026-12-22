'use client';

import { useActionState, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { connectInstagramAutomation, manualInstagramReply, removeInstagramAutomationRule, saveInstagramAutomationRule, setInstagramAutomationEnabled } from './automation-actions';

type Connection = { id: string; version: string; username: string };
type Rule = { id: string; version: string; kind: string; keyword: string; responseText: string; publicReplyText: string | null; enabled: boolean };
const initialState = { message: '', success: false };
const input = 'w-full rounded-xl border border-white/10 bg-[#10111b] px-3 py-2.5 text-slate-100 placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-indigo-400 disabled:opacity-50';
const primary = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-400 focus-visible:outline-2 focus-visible:outline-indigo-400 disabled:cursor-not-allowed disabled:opacity-50';
const secondary = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/3 px-4 py-2.5 text-sm font-medium text-slate-100 hover:bg-white/8 focus-visible:outline-2 focus-visible:outline-indigo-400 disabled:cursor-not-allowed disabled:opacity-50';

function ConnectionFields({ connection }: { connection: Connection }) {
  return <><input type="hidden" name="connectionId" value={connection.id} /><input type="hidden" name="version" value={connection.version} /></>;
}

function Notice({ state }: { state: { message: string; success?: boolean } }) {
  return state.message ? <p role="status" aria-live="polite" className={`text-sm ${state.success ? 'text-emerald-300' : 'text-amber-300'}`}>{state.message}</p> : null;
}

export function RefreshActivity() {
  const router = useRouter();
  return <button type="button" className={secondary} onClick={() => router.refresh()}><RefreshCw className="size-4" />Actualizar actividad</button>;
}

export function SubscriptionForm({ connection, refreshLive = false }: { connection: Connection; refreshLive?: boolean }) {
  const [state, action, pending] = useActionState(connectInstagramAutomation, initialState);
  return <form action={action} className="space-y-3">
    <ConnectionFields connection={connection} />
    {refreshLive && <input type="hidden" name="refreshLive" value="yes" />}
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="confirm" value="yes" required disabled={pending} className="mt-1 size-4 shrink-0 accent-indigo-500" />Autorizo la recepción de mensajes y comentarios, incluidos los vivos, de @{connection.username} en SmartBrew.</label>
    <button disabled={pending} className={refreshLive ? secondary : primary}>{pending ? 'Conectando…' : refreshLive ? 'Actualizar recepción (incluye vivos)' : 'Habilitar recepción de mensajes y comentarios'}</button>
    <Notice state={state} />
  </form>;
}

export function AutomationToggle({ connection, enabled, canEnable }: { connection: Connection; enabled: boolean; canEnable: boolean }) {
  const [state, action, pending] = useActionState(setInstagramAutomationEnabled, initialState);
  return <form action={action} className="space-y-3">
    <ConnectionFields connection={connection} /><input type="hidden" name="enabled" value={enabled ? 'no' : 'yes'} />
    {!enabled && <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="confirm" value="yes" required disabled={pending || !canEnable} className="mt-1 size-4 shrink-0 accent-indigo-500" />Autorizo a SmartBrew a responder automáticamente desde @{connection.username} según mis reglas activas.</label>}
    <button disabled={pending || (!enabled && !canEnable)} className={enabled ? secondary : primary}>{pending ? 'Guardando…' : enabled ? 'Pausar respuestas automáticas' : 'Activar respuestas automáticas'}</button>
    <Notice state={state} />
  </form>;
}

export function RuleEditor({ connection, rule, disabled, automationEnabled }: { connection: Connection; rule?: Rule; disabled: boolean; automationEnabled: boolean }) {
  const [state, action, pending] = useActionState(saveInstagramAutomationRule, initialState);
  const [kind, setKind] = useState(rule?.kind || 'DM');
  const [keyword, setKeyword] = useState(rule?.keyword || '');
  const [responseText, setResponseText] = useState(rule?.responseText || '');
  const [publicReplyText, setPublicReplyText] = useState(rule?.publicReplyText || '');
  const [enabled, setEnabled] = useState(rule?.enabled || false);
  const locked = disabled || pending;
  return <form action={action} className="space-y-3">
    <ConnectionFields connection={connection} />
    {rule && <><input type="hidden" name="ruleId" value={rule.id} /><input type="hidden" name="ruleVersion" value={rule.version} /></>}
    <fieldset disabled={locked} className="space-y-3">
      <label className="block space-y-1 text-sm font-medium">Cuando recibo<select name="kind" className={input} value={kind} onChange={event => setKind(event.target.value)} aria-label="Tipo de regla"><option value="DM">Un mensaje directo (DM)</option><option value="COMMENT">Un comentario en una publicación</option></select></label>
      <label className="block space-y-1 text-sm font-medium">Palabra clave o frase<input required name="keyword" className={input} maxLength={80} placeholder="info" value={keyword} onChange={event => setKeyword(event.target.value)} /></label>
      <p className="text-xs text-slate-400">Por ejemplo, una regla para «info» puede responder a «Info por favor», «inf», «infs» y «quiero saber más». Si existe una regla para la frase exacta, tiene prioridad.</p>
      <label className="block space-y-1 text-sm font-medium">Respuesta privada<textarea required name="responseText" rows={3} className={input} maxLength={1000} placeholder="Gracias por escribirnos. Visitá nuestro sitio…" value={responseText} onChange={event => setResponseText(event.target.value)} /></label>
      <p className="text-xs text-slate-400">El mensaje enviado incluirá el aviso «Respuesta automática:». Podés escribir un enlace en el texto. El aviso y la respuesta juntos deben tener hasta 1000 bytes.</p>
      {kind === 'COMMENT' && <><label className="block space-y-1 text-sm font-medium">Respuesta pública al comentario (opcional)<textarea name="publicReplyText" rows={2} className={input} maxLength={1000} placeholder="¡Gracias por tu consulta! Te enviamos un mensaje." value={publicReplyText} onChange={event => setPublicReplyText(event.target.value)} /></label><p className="text-xs text-slate-400">Se enviará una respuesta privada por comentario válido. Si se acepta, SmartBrew puede publicar también la respuesta pública.</p></>}
      <label className="flex gap-2 text-sm"><input type="checkbox" name="enabled" value="yes" checked={enabled} className="size-4 shrink-0 accent-indigo-500" onChange={event => setEnabled(event.target.checked)} /> Habilitar esta regla</label>
      {enabled && automationEnabled && <p className="text-sm text-amber-300">Al guardar, esta regla podrá enviar respuestas automáticamente desde @{connection.username}.</p>}
      <button className={primary} disabled={locked}>{pending ? 'Guardando…' : rule ? 'Guardar cambios' : 'Crear regla'}</button>
    </fieldset>
    <Notice state={state} />
  </form>;
}

export function RemoveRule({ connection, rule }: { connection: Connection; rule: Rule }) {
  const [state, action, pending] = useActionState(removeInstagramAutomationRule, initialState);
  return <details className="pt-2 text-sm"><summary className="cursor-pointer text-slate-400 hover:text-red-300">Eliminar regla</summary><form action={action} className="mt-2 space-y-2">
    <ConnectionFields connection={connection} /><input type="hidden" name="ruleId" value={rule.id} /><input type="hidden" name="ruleVersion" value={rule.version} />
    <label className="flex items-start gap-2"><input type="checkbox" name="confirm" value="yes" required disabled={pending} className="mt-1 size-4 shrink-0 accent-indigo-500" />Confirmo eliminar la regla «{rule.keyword}».</label>
    <button className={secondary} disabled={pending}>{pending ? 'Eliminando…' : 'Eliminar regla'}</button><Notice state={state} />
  </form></details>;
}

export function ManualReplyForm({ connection, eventId }: { connection: Connection; eventId: string }) {
  const [state, action, pending] = useActionState(manualInstagramReply, initialState);
  const [responseText, setResponseText] = useState('');
  return <details className="text-sm"><summary className="cursor-pointer text-indigo-300 font-semibold">Responder desde SmartBrew</summary>
    <form action={action} className="mt-3 space-y-3">
      <ConnectionFields connection={connection} /><input type="hidden" name="eventId" value={eventId} />
      <label className="block space-y-1">Mensaje<textarea required name="responseText" rows={3} className={input} maxLength={1000} value={responseText} onChange={event => setResponseText(event.target.value)} disabled={pending || state.success} /></label>
      <label className="flex items-start gap-2"><input type="checkbox" name="confirm" value="yes" required disabled={pending || state.success} className="mt-1 size-4 shrink-0 accent-indigo-500" />Confirmo enviar este mensaje real al remitente de esta conversación desde @{connection.username}.</label>
      <button className={primary} disabled={pending || state.success}>{pending ? 'Enviando…' : 'Enviar mensaje'}</button>
      <Notice state={state} />
    </form>
  </details>;
}
