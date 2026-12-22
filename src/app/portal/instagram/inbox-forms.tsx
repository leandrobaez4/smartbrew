'use client';

import { useActionState, useState } from 'react';
import { Send, Trash2, Plus, AlarmClock } from 'lucide-react';
import { replyInbox, updateInboxContact, type InboxActionState } from './inbox-actions';

const initial: InboxActionState = { message: '', ok: false };
const input = 'w-full rounded-lg border border-white/10 bg-[#121420] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-400';
const button = 'rounded-lg border border-white/12 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-50';
const primary = 'flex items-center justify-center gap-2 rounded-lg bg-indigo-500 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50';
const freshId = () => globalThis.crypto.randomUUID().replaceAll('-', '');
type Ref = { connectionId: string; contactId: string };

function Hidden({ connectionId, contactId }: Ref) {
  return <><input type="hidden" name="connectionId" value={connectionId} /><input type="hidden" name="contactId" value={contactId} /></>;
}
function Notice({ state }: { state: InboxActionState }) {
  return state.message ? <p role="status" className={`text-xs leading-relaxed ${state.ok ? 'text-emerald-300' : 'text-amber-200'}`}>{state.message}</p> : null;
}

export function InboxReply({ id, enabled, snippets, ...contact }: Ref & { id: string; enabled: boolean; snippets: { id: string; title: string; text: string }[] }) {
  const [text, setText] = useState('');
  const [requestId, setRequestId] = useState(id);
  const [state, action, sending] = useActionState(async (prior: InboxActionState, form: FormData) => {
    const result = await replyInbox(prior, form);
    if (result.ok) setText('');
    setRequestId(freshId());
    return result;
  }, initial);
  return <form action={action} className="space-y-3 border-t border-white/10 pt-4">
    <Hidden {...contact} /><input type="hidden" name="requestId" value={requestId} />
    {snippets.length > 0 && <label className="block space-y-1 text-xs text-slate-300">Respuesta guardada<select aria-label="Insertar respuesta guardada" value="" disabled={!enabled || sending} className={input} onChange={event => { const snippet = snippets.find(item => item.id === event.target.value); if (snippet) setText(snippet.text); }}><option value="">Elegir texto para el borrador…</option>{snippets.map(snippet => <option key={snippet.id} value={snippet.id}>{snippet.title}</option>)}</select></label>}
    <textarea className={`${input} min-h-20 resize-y`} aria-label="Mensaje" name="text" placeholder="Escribí tu respuesta…" value={text} onChange={event => setText(event.currentTarget.value)} maxLength={1000} required disabled={!enabled || sending} />
    <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-slate-400">Enviar pausa la automatización.</p><button className={primary} disabled={!enabled || sending || !text.trim()}><Send className="size-4" />{sending ? 'Enviando…' : 'Enviar'}</button></div><Notice state={state} />
  </form>;
}

export function ContactToggle({ action: operation, label, ...contact }: Ref & { action: string; label: string }) {
  const [state, action, pending] = useActionState(updateInboxContact, initial);
  return <form action={action} className="space-y-1"><Hidden {...contact} /><input type="hidden" name="action" value={operation} /><button className={button} disabled={pending}>{pending ? 'Guardando…' : label}</button><Notice state={state} /></form>;
}

export function ContactEditor({ contactId, connectionId, displayName, notes, tags, email, phone, allowed, deleteAllowed }: Ref & { displayName: string; notes: string; tags: string[]; email: string; phone: string; allowed: boolean; deleteAllowed: boolean }) {
  const [state, action, pending] = useActionState(updateInboxContact, initial);
  const [deleteState, remove, deleting] = useActionState(updateInboxContact, initial);
  return <div className="space-y-4">
    <details className="space-y-3 border-t border-white/10 pt-3" open={!allowed}><summary className="cursor-pointer text-sm font-medium text-slate-200">Datos de contacto</summary><p className="break-words text-xs text-slate-400">{email || phone || 'Sin datos adicionales'}{tags.length ? ` · ${tags.join(', ')}` : ''}</p><form action={action} className="mt-3 space-y-3" key={`${displayName}:${notes}:${tags.join(',')}:${email}:${phone}`}>
      <Hidden contactId={contactId} connectionId={connectionId} /><input type="hidden" name="action" value="save" />
      <label className="block space-y-1 text-xs font-medium text-slate-300">Nombre<input className={input} name="displayName" defaultValue={displayName} maxLength={100} placeholder="Identificación interna" disabled={!allowed || pending}/></label>
      <label className="block space-y-1 text-xs font-medium text-slate-300">Etiquetas<input className={input} name="tags" defaultValue={tags.join(', ')} placeholder="cliente, consulta, venta" disabled={!allowed || pending}/></label>
      <label className="block space-y-1 text-xs font-medium text-slate-300">Email<input className={input} name="email" type="email" defaultValue={email} maxLength={254} disabled={!allowed || pending}/></label>
      <label className="block space-y-1 text-xs font-medium text-slate-300">Teléfono<input className={input} name="phone" type="tel" defaultValue={phone} maxLength={50} disabled={!allowed || pending}/></label>
      <label className="block space-y-1 text-xs font-medium text-slate-300">Notas<textarea className={input} name="notes" rows={4} maxLength={3000} defaultValue={notes} disabled={!allowed || pending}/></label>
      {allowed && <button disabled={pending} className={primary}>Guardar contacto</button>}<Notice state={state} />
    </form></details>
    {deleteAllowed && <details className="rounded-lg border border-rose-400/15 p-3"><summary className="cursor-pointer text-xs font-medium text-rose-300">Eliminar datos del contacto</summary><form action={remove} className="mt-3 space-y-3"><Hidden contactId={contactId} connectionId={connectionId}/><input type="hidden" name="action" value="delete"/><label className="flex items-start gap-2 text-xs text-slate-300"><input name="confirm" value="yes" type="checkbox" required className="mt-0.5"/>Confirmo eliminar ficha, mensajes y datos guardados de este contacto.</label><button disabled={deleting} className={`${button} flex items-center gap-2 text-rose-300`}><Trash2 className="size-4"/>Eliminar</button><Notice state={deleteState}/></form></details>}
  </div>;
}

export function ContactAssignee({ options, current, ...contact }: Ref & { options: { id: string; name: string }[]; current: string | null }) {
  const [state, action, pending] = useActionState(updateInboxContact, initial);
  return <form action={action} className="space-y-2"><Hidden {...contact}/><input type="hidden" name="action" value="assign"/><label className="block space-y-1 text-xs font-medium text-slate-300">Asignar a<select className={input} name="assignee" defaultValue={current ?? ''} disabled={pending} key={current ?? 'none'}><option value="">Sin asignar</option>{options.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label><button disabled={pending} className={button}>Asignar</button><Notice state={state}/></form>;
}

function CustomFieldEditor({ field, current, ...contact }: Ref & { field: string; current: string }) {
  const [state, action, pending] = useActionState(updateInboxContact, initial);
  return <form action={action} className="space-y-2 rounded-lg border border-white/8 bg-[#121420] p-3"><Hidden {...contact}/><input name="fieldKey" value={field} type="hidden"/><label className="block space-y-1 text-xs font-medium text-indigo-300">{field}<input className={input} name="fieldValue" defaultValue={current} maxLength={1000} disabled={pending}/></label><div className="flex gap-2"><button name="action" value="field-save" className={button} disabled={pending}>Guardar</button><button name="action" value="field-delete" className={button} aria-label={`Eliminar campo ${field}`} disabled={pending}><Trash2 className="size-4"/></button></div><Notice state={state}/></form>;
}

export function ContactCustomFields({ fields, allowed, ...contact }: Ref & { fields: Record<string, string>; allowed: boolean }) {
  const [state, action, pending] = useActionState(updateInboxContact, initial);
  return <details className="space-y-3 border-t border-white/10 pt-3"><summary className="cursor-pointer text-sm font-medium text-slate-200">Campos personalizados ({Object.keys(fields).length})</summary>{Object.entries(fields).map(([key, value]) => allowed ? <CustomFieldEditor key={`${key}:${value}`} {...contact} field={key} current={value}/> : <dl key={key} className="rounded-lg bg-[#121420] p-2"><dt className="text-xs text-indigo-300">{key}</dt><dd className="mt-1 break-words text-sm text-slate-200">{value}</dd></dl>)}{allowed && <details><summary className="flex cursor-pointer items-center gap-1 text-xs text-indigo-300"><Plus className="size-4"/>Agregar campo</summary><form action={action} className="mt-3 space-y-2"><Hidden {...contact}/><input type="hidden" name="action" value="field-save"/><label className="block space-y-1 text-xs text-slate-300">Clave<input name="fieldKey" aria-label="Clave del campo" required pattern={'[a-zA-Z0-9_\\-]{1,40}'} maxLength={40} className={input} placeholder="interes" disabled={pending}/></label><label className="block space-y-1 text-xs text-slate-300">Valor<input name="fieldValue" className={input} maxLength={1000} disabled={pending}/></label><p className="text-xs text-slate-500">Usá letras, números, guiones o guiones bajos. Evitá contraseñas, claves y datos de pago.</p><button disabled={pending} className={button}>Agregar</button><Notice state={state}/></form></details>}</details>;
}

export function ContactReminder({ current, ...contact }: Ref & { current: string | null }) {
  const [state, action, pending] = useActionState(updateInboxContact, initial);
  return <details className="space-y-2 rounded-lg border border-white/10 p-3"><summary className="flex cursor-pointer flex-wrap items-center gap-2 text-xs text-slate-300"><AlarmClock className="size-4 text-indigo-300"/>Recordatorio {current && <span className="text-indigo-200">{new Date(current).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })}</span>}</summary><form action={action} className="mt-3 space-y-2"><Hidden {...contact}/><input name="action" type="hidden" value="reminder"/><label className="block space-y-1 text-xs text-slate-300">Recordar en<select className={input} name="duration" defaultValue="60" disabled={pending}><option value="30">30 minutos</option><option value="60">1 hora</option><option value="240">4 horas</option><option value="1440">1 día</option><option value="2880">2 días</option><option value="10080">7 días</option><option value="0">Quitar recordatorio</option></select></label><p className="text-xs text-slate-400">Aparece en la bandeja de recordatorios. El envío manual sigue sujeto a la ventana de Instagram.</p><button className={button} disabled={pending}>Guardar recordatorio</button><Notice state={state}/></form></details>;
}
