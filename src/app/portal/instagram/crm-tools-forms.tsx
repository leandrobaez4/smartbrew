'use client';
import { useActionState, useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type { ContactSegmentCondition } from '@/lib/flow-contact-segments';
import type { CrmScope } from '@/lib/flow-crm-tools';
import type { InboxActionState } from './inbox-actions';
import { bulkContacts, saveSegment, saveSnippet } from './crm-tools-actions';

export const crmInput = 'min-w-0 w-full rounded-lg border border-white/10 bg-[#121420] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-400';
export const crmButton = 'inline-flex items-center justify-center gap-2 rounded-lg border border-white/12 bg-white/5 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-white/10 disabled:opacity-50';
export function CrmSelect({ label, value, options }: { label: string; value: string; options: { value: string; label: string; href: string }[] }) {
  const router = useRouter();
  return <label className="min-w-0"><span className="sr-only">{label}</span><select aria-label={label} className={`${crmInput} cursor-pointer`} value={value} onChange={event => { const item = options.find(option => option.value === event.target.value); if (item) router.push(item.href, { scroll: false }); }}>{options.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>;
}
const primary = `${crmButton} border-indigo-400/30 bg-indigo-600 hover:bg-indigo-500`;
const initial: InboxActionState = { message: '', ok: false };
export function CrmHidden({ workspaceId, connectionId, authorizationAt }: CrmScope) { return <><input name="workspaceId" type="hidden" value={workspaceId}/><input name="connectionId" type="hidden" value={connectionId}/><input name="authorizationAt" type="hidden" value={authorizationAt}/></>; }
function Message({ state }: { state: InboxActionState }) { return state.message ? <p role="status" className={`text-xs leading-relaxed ${state.ok ? 'text-emerald-200' : 'text-amber-200'}`}>{state.message}</p> : null; }
const typeLabels: Record<ContactSegmentCondition['type'], string> = { tag: 'Tiene etiqueta', 'no-tag': 'Sin etiqueta', field: 'Campo igual a', status: 'Estado de conversación', paused: 'Pausa manual', 'opted-out': 'Baja de automatizaciones', unread: 'Sin leer', assigned: 'Asignación', recent: 'Interacción reciente' };
function conditionFor(type: ContactSegmentCondition['type']): ContactSegmentCondition {
  switch (type) {
    case 'tag': case 'no-tag': return { type, value: '' };
    case 'field': return { type, key: '', value: '' };
    case 'status': return { type, value: 'OPEN' };
    case 'recent': return { type, days: 7 };
    default: return { type, value: true };
  }
}
export function SegmentEditor({ scope, segment }: { scope: CrmScope; segment?: { id: string; name: string; conditions: ContactSegmentCondition[] } }) {
  const [state, action, pending] = useActionState(saveSegment, initial);
  const [conditions, setConditions] = useState<ContactSegmentCondition[]>(segment?.conditions ?? [{ type: 'tag', value: '' }]);
  const [name, setName] = useState(segment?.name ?? '');
  const key = segment?.id ?? 'new';
  function update(i: number, value: ContactSegmentCondition) { setConditions(current => current.map((item, index) => index === i ? value : item)); }
  return <form action={action} className="space-y-3 rounded-lg border border-white/10 bg-[#121420] p-3"><CrmHidden {...scope}/><input type="hidden" name="id" value={segment?.id ?? ''}/><input type="hidden" name="conditions" value={JSON.stringify(conditions)}/><fieldset disabled={pending} className="space-y-3"><label className="block space-y-1 text-xs text-slate-300">Nombre del segmento<input name="name" required maxLength={80} value={name} onChange={event => setName(event.target.value)} className={crmInput} placeholder="Ej. Clientes sin atención"/></label><p className="text-xs leading-relaxed text-slate-400">Los contactos entran automáticamente al segmento cuando cumplen todos sus filtros.</p>{conditions.map((item, i) => <div key={`${key}:${i}`} className="space-y-2 rounded-lg border border-white/8 p-2"><div className="flex gap-2"><label className="min-w-0 flex-1"><span className="sr-only">Condición {i + 1}</span><select className={crmInput} value={item.type} onChange={event => update(i, conditionFor(event.target.value as ContactSegmentCondition['type']))}>{Object.entries(typeLabels).map(([type, label]) => <option value={type} key={type}>{label}</option>)}</select></label><button type="button" className={crmButton} disabled={conditions.length === 1} onClick={() => setConditions(current => current.filter((_, index) => index !== i))} aria-label={`Quitar condición ${i + 1}`}><Trash2 className="size-4"/></button></div>{(item.type === 'tag' || item.type === 'no-tag') && <input className={crmInput} aria-label="Etiqueta" value={item.value} required maxLength={50} placeholder="cliente" onChange={event => update(i, { ...item, value: event.target.value })}/>}{item.type === 'field' && <div className="grid gap-2 sm:grid-cols-2"><input className={crmInput} required aria-label="Clave del campo" placeholder="interes" value={item.key} onChange={event => update(i, { ...item, key: event.target.value })} maxLength={40}/><input className={crmInput} required aria-label="Valor del campo" placeholder="precio" value={item.value} onChange={event => update(i, { ...item, value: event.target.value })} maxLength={1000}/></div>}{item.type === 'status' && <select className={crmInput} aria-label="Estado de conversación" value={item.value} onChange={event => update(i, { ...item, value: event.target.value as 'OPEN' | 'CLOSED' })}><option value="OPEN">Abierta</option><option value="CLOSED">Cerrada</option></select>}{item.type === 'recent' && <label className="flex items-center gap-2 text-xs text-slate-300"><input className={crmInput} required type="number" min={1} max={30} value={item.days} onChange={event => update(i, { ...item, days: Number(event.target.value) })}/> días</label>}{(item.type === 'paused' || item.type === 'opted-out' || item.type === 'unread' || item.type === 'assigned') && <select className={crmInput} aria-label="Valor de condición" value={item.value ? 'yes' : 'no'} onChange={event => update(i, { ...item, value: event.target.value === 'yes' })}><option value="yes">Sí</option><option value="no">No</option></select>}</div>)}<div className="flex flex-wrap gap-2"><button type="button" className={crmButton} disabled={conditions.length >= 8} onClick={() => setConditions(items => [...items, { type: 'tag', value: '' }])}><Plus className="size-4"/>Agregar filtro</button><button name="operation" value="save" className={primary}><Check className="size-4"/>{pending ? 'Guardando…' : 'Guardar segmento'}</button>{segment && <button name="operation" value="delete" className={crmButton} formNoValidate>Eliminar segmento</button>}</div></fieldset><Message state={state}/></form>;
}

export function ContactBulkActions({ scope, selected, setSelected, options }: { scope: CrmScope; selected: string[]; setSelected: (value: string[]) => void; options: { id: string; name: string }[] }) {
  const [operation, setOperation] = useState('tag-add');
  const [state, action, pending] = useActionState(async (previous: InboxActionState, form: FormData) => { const result = await bulkContacts(previous, form); if (result.ok) setSelected([]); return result; }, initial);
  if (selected.length === 0) return state.message ? <div className="pb-3"><Message state={state}/></div> : null;
  return <form action={action} className="space-y-3 rounded-xl border border-indigo-400/20 bg-indigo-500/5 p-3"><CrmHidden {...scope}/>{selected.map(id => <input type="hidden" name="contactId" value={id} key={id}/>)}<fieldset disabled={pending || selected.length === 0} className="space-y-2"><div className="flex flex-wrap items-center gap-2"><strong className="text-sm text-indigo-200">{selected.length} contactos seleccionados</strong><button type="button" className="text-xs text-slate-400 underline" onClick={() => setSelected([])}>Limpiar selección</button></div><div className="flex flex-wrap items-end gap-2"><label className="min-w-36 flex-1 space-y-1 text-xs text-slate-300">Acción<select name="operation" value={operation} onChange={event => setOperation(event.target.value)} className={crmInput}><option value="tag-add">Agregar etiqueta</option><option value="tag-remove">Quitar etiqueta</option><option value="assign">Asignar operador</option><option value="pause">Pausar automatizaciones</option><option value="resume">Reanudar automatizaciones</option><option value="close">Cerrar conversaciones</option><option value="open">Reabrir conversaciones</option><option value="read">Marcar como leídas</option><option value="unread">Marcar sin leer</option></select></label>{(operation === 'tag-add' || operation === 'tag-remove') && <label className="min-w-32 flex-1 space-y-1 text-xs text-slate-300">Etiqueta<input className={crmInput} name="tag" required maxLength={50}/></label>}{operation === 'assign' && <label className="min-w-32 flex-1 space-y-1 text-xs text-slate-300">Operador<select name="assignee" className={crmInput}><option value="">Sin asignar</option>{options.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>}</div><div className="flex flex-wrap items-center justify-between gap-2"><label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" name="confirm" value="yes" required className="accent-indigo-500"/>Aplicar a los contactos seleccionados.</label><button disabled={pending} className={primary}>{pending ? 'Guardando…' : 'Aplicar'}</button></div></fieldset><Message state={state}/></form>;
}

type ReplySnippet = { id: string; title: string; text: string };
function SnippetEditor({ scope, snippet }: { scope: CrmScope; snippet?: ReplySnippet }) {
  const [state, action, pending] = useActionState(saveSnippet, initial);
  return <form action={action} className="space-y-2 rounded-lg border border-white/10 p-3"><CrmHidden {...scope}/><input type="hidden" name="id" value={snippet?.id ?? ''}/><fieldset disabled={pending} className="space-y-2"><label className="block space-y-1 text-xs text-slate-300">Título<input name="title" defaultValue={snippet?.title ?? ''} className={crmInput} required maxLength={80} placeholder="Horario de atención"/></label><label className="block space-y-1 text-xs text-slate-300">Respuesta<textarea name="text" rows={3} defaultValue={snippet?.text ?? ''} className={crmInput} required maxLength={1000}/></label><div className="flex gap-2"><button name="operation" value="save" className={primary}>{pending ? 'Guardando…' : 'Guardar'}</button>{snippet && <button name="operation" value="delete" className={crmButton} formNoValidate>Eliminar</button>}</div></fieldset><Message state={state}/></form>;
}
export function SnippetsLibrary({ scope, snippets, canManage }: { scope: CrmScope; snippets: ReplySnippet[]; canManage: boolean }) {
  return <details className="space-y-3 rounded-xl border border-white/10 bg-[#121420] p-3"><summary className="cursor-pointer text-xs font-medium text-indigo-200">Respuestas guardadas ({snippets.length})</summary><p className="text-xs text-slate-400">Seleccioná una respuesta desde el editor del mensaje para cargarla como borrador. El operador confirma el envío.</p>{snippets.map(snippet => <details key={`${snippet.id}:${snippet.title}:${snippet.text}`} className="space-y-2 rounded-lg border border-white/8 p-2"><summary className="cursor-pointer text-xs text-slate-200">{snippet.title}</summary>{canManage ? <SnippetEditor scope={scope} snippet={snippet}/> : <p className="whitespace-pre-wrap break-words text-xs text-slate-400">{snippet.text}</p>}</details>)}{canManage && <details className="space-y-2"><summary className="cursor-pointer text-xs text-indigo-300">Nueva respuesta</summary><SnippetEditor scope={scope}/></details>}</details>;
}

export function InboxRefresh() {
  const router = useRouter();
  const [enabled, setEnabled] = useState(false);
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible' || document.activeElement?.matches('input,textarea,select,[contenteditable=true]')) return;
      const draft = document.querySelector<HTMLTextAreaElement>('textarea[name="text"][aria-label="Mensaje"]');
      if (draft?.value.trim()) return;
      router.refresh();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [enabled, router]);
  return <div className="flex items-center gap-2"><button className={crmButton} disabled={pending} onClick={() => startTransition(() => router.refresh())} type="button" aria-label="Actualizar conversaciones"><RefreshCw className={`size-4 ${pending ? 'animate-spin' : ''}`}/></button><label className="flex items-center gap-1 text-xs text-slate-400"><input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} className="accent-indigo-500"/>Auto</label></div>;
}
