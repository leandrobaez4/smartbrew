'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { BrainCircuit, Sparkles, ArrowRight } from 'lucide-react';
import type { DraftGoal, DraftOrigin } from '@/lib/flow-ai-drafts';
import type { FlowGraph } from '@/lib/flow-engine-graph';
import { createSuggestedFlow } from './ai-draft-actions';
import { saveFlow } from './flows-actions';

const goals: { id: DraftGoal; label: string }[] = [
  { id: 'link', label: 'Compartir un enlace' }, { id: 'qualify', label: 'Identificar interesados' }, { id: 'email', label: 'Capturar emails con consentimiento' }, { id: 'faq', label: 'Responder preguntas frecuentes' }, { id: 'handoff', label: 'Derivar a una persona' },
];
const input = 'mt-2 w-full rounded-lg border border-white/12 bg-[#10131e] px-3 py-2.5 text-sm text-white focus:outline-2 focus:outline-indigo-400';
const primary = 'inline-flex items-center gap-2 rounded-lg bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50';
export function AiDraftPanel({ scope, enabled }: { scope: { connectionId: string; workspaceId: string }; enabled: boolean }) {
  const router = useRouter();
  const [origin, setOrigin] = useState<DraftOrigin>('dm');
  const [goal, setGoal] = useState<DraftGoal>('qualify');
  const [description, setDescription] = useState('');
  const [destination, setDestination] = useState('');
  const [result, setResult] = useState<{ title: string; graph: FlowGraph }>();
  const [message, setMessage] = useState('');
  const [pending, startTransition] = useTransition();
  function generate() {
    const form = new FormData();
    Object.entries({ ...scope, origin, goal, description, destination }).forEach(([key, value]) => form.set(key, value));
    setResult(undefined); setMessage('');
    startTransition(async () => { const response = await createSuggestedFlow(form); setMessage(response.message); setResult(response.suggestion); });
  }
  function save() {
    if (!result) return;
    const form = new FormData();
    Object.entries({ ...scope, id: '', updatedAt: '', operation: 'draft', title: result.title, graph: JSON.stringify(result.graph) }).forEach(([key, value]) => form.set(key, value));
    startTransition(async () => { const response = await saveFlow(form); setMessage(response.message); if (response.ok && response.id) router.push(`/portal/instagram?view=flows&flow=${response.id}`); });
  }
  return <section id="crear-con-ia" className="space-y-4 rounded-2xl border border-indigo-400/20 bg-[#191b2a] p-5 sm:p-6"><div className="flex items-start gap-3"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-indigo-500/15 text-indigo-300"><Sparkles size={24}/></span><div><h2 className="text-lg font-semibold text-white">Creá una automatización con IA</h2><p className="mt-1 text-sm text-slate-400">Contanos qué ofrece tu negocio y qué querés lograr. Revisá la propuesta y continuá en el editor.</p></div></div><form className="space-y-3" onSubmit={event => { event.preventDefault(); generate(); }}><label className="block text-sm text-slate-300">Descripción del negocio y objetivo<textarea className={input} value={description} onChange={event => setDescription(event.target.value)} rows={4} maxLength={1200} required disabled={pending} placeholder="Vendemos accesorios de café y queremos ayudar a elegir el producto ideal…"/></label><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm text-slate-300">Interacción inicial<select className={input} disabled={pending} value={origin} onChange={event => { const value = event.target.value as DraftOrigin; setOrigin(value); if (value === 'comment' && !['link','handoff'].includes(goal)) setGoal('link'); }}><option value="dm">Mensaje privado</option><option value="story">Respuesta a historia</option><option value="comment">Comentario en publicación</option></select></label><label className="text-sm text-slate-300">Objetivo<select className={input} disabled={pending} value={goal} onChange={event => setGoal(event.target.value as DraftGoal)}>{goals.filter(item => origin !== 'comment' || ['link','handoff'].includes(item.id)).map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label></div>{goal === 'link' && <label className="block text-sm text-slate-300">Enlace HTTPS<input className={input} type="url" required value={destination} onChange={event => setDestination(event.target.value)} placeholder="https://tu-tienda.com" disabled={pending}/></label>}<button className={primary} disabled={pending || !enabled}><BrainCircuit size={18}/>{pending ? 'Preparando…' : 'Generar propuesta'}</button>{!enabled && <p className="text-xs text-amber-200">Para usar el asistente, activá la IA de tu negocio.</p>}</form>{message && <p role="status" className="text-sm text-indigo-200">{message}</p>}{result && <div className="space-y-3 rounded-xl border border-white/10 bg-[#11131f] p-4"><h3 className="font-semibold text-white">{result.title}</h3><p className="text-sm text-slate-400">Disparador: {result.graph.trigger.keyword}</p><ul className="space-y-2 text-sm text-slate-300">{result.graph.nodes.map(node => <li key={node.id} className="rounded-lg border border-white/8 p-2">{node.type === 'message' ? node.text : node.type === 'wait' ? `Esperar respuesta${node.field ? ` y guardar ${node.field}` : ''}` : node.type === 'ai' ? 'Consultar conocimiento del negocio' : node.type === 'condition' ? 'Evaluar respuesta' : node.type === 'handoff' ? 'Derivar al equipo' : node.type === 'tag' ? `Etiqueta: ${node.tag}` : 'Acción del flujo'}</li>)}</ul><button type="button" className={primary} disabled={pending} onClick={save}>Guardar y editar borrador <ArrowRight size={16}/></button></div>}</section>;
}
