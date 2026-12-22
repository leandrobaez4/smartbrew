'use client';

import { useState } from 'react';
import { Play, RotateCcw } from 'lucide-react';
import { applyFlowTag, matchesContactCondition, validateFlowGraph, type FlowGraph } from '@/lib/flow-engine-graph';
import { captureContactField } from '@/lib/flow-contact-fields';

function normalize(text: string) { return text.trim().normalize('NFKC').toLowerCase(); }
type PreviewContact = { tags: string[]; fields: Record<string, string> };
type PreviewState = { active: string | null; text: string; trail: string[]; waiting: boolean; field: string | null; contact: PreviewContact };

function advance(graph: FlowGraph, start: string | null, text: string, trail: string[] = [], inputContact: PreviewContact = { tags: [], fields: {} }): PreviewState {
  let next = start;
  let contact = { tags: [...inputContact.tags], fields: { ...inputContact.fields } };
  const log = [...trail];
  for (let i = 0; next && i < graph.nodes.length; i++) {
    const node = graph.nodes.find(item => item.id === next);
    if (!node) break;
    if (node.type === 'wait') return { active: node.next, text, trail: log, waiting: true, field: node.field ?? null, contact };
    if (node.type === 'handoff') { log.push('Derivado a atención humana.'); next = null; }
    else if (node.type === 'close') { log.push('Conversación cerrada.'); next = null; }
    else if (node.type === 'condition') {
      const yes = node.source && node.source !== 'message' ? matchesContactCondition(node, contact) : normalize(text) === normalize(node.value);
      log.push(`Condición: ${yes ? 'sí' : 'no'}.`);
      next = yes ? node.yes : node.no;
    } else {
      if (node.type === 'message') log.push(`Flow: ${node.text}`, ...(node.quickReplies?.length ? [`Opciones: ${node.quickReplies.join(', ')}`] : []), ...(node.urlButtons ?? []).map(link => `Botón: ${link.title} → ${link.url}`));
      else if (node.type === 'delay') log.push(`Espera simulada: ${node.minutes} minutos.`);
      else if (node.type === 'tag') {
        contact = { ...contact, tags: applyFlowTag(contact.tags, node.tag, node.operation) };
        log.push(`${node.operation === 'remove' ? 'Etiqueta eliminada' : 'Etiqueta agregada'}: ${node.tag}.`);
      }
      else if (node.type === 'ai') {
        log.push('Consulta simulada a la base de conocimiento: respuesta no encontrada.');
        next = node.fallback ?? null;
        continue;
      }
      else log.push('Consulta simulada al producto asociado.');
      next = node.next;
    }
  }
  return { active: null, text, trail: log, waiting: false, field: null, contact };
}

export function FlowPreview({ graph }: { graph: FlowGraph }) {
  const [text, setText] = useState('');
  const [state, setState] = useState<PreviewState | null>(null);
  const result = validateFlowGraph(graph);
  if (result.error) return <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">{result.error}</p>;
  function run() {
    if (!result.graph) return;
    const value = text.trim();
    setState(current => {
      if (!current?.waiting) return advance(result.graph!, graph.start, value, value ? [`Contacto: ${value}`] : []);
      const trail = [...current.trail, `Contacto: ${value}`];
      if (!current.field) return advance(result.graph!, current.active, value, trail, current.contact);
      const captured = captureContactField(current.field, value);
      if (!captured) return { ...current, trail: [...trail, 'El valor no es válido. El flujo espera una nueva respuesta.'] };
      const contact = { ...current.contact, fields: { ...current.contact.fields, [captured.key]: captured.value } };
      return advance(result.graph!, current.active, value, [...trail, `Campo guardado: ${captured.key}`], contact);
    });
    setText('');
  }
  return <section className="space-y-3 rounded-xl border border-slate-700 bg-[#161827] p-5"><div className="flex justify-between gap-2"><h3 className="font-semibold text-white">Simulación de conversación</h3><button type="button" onClick={() => { setState(null); setText(''); }} className="inline-flex items-center gap-2 text-xs text-slate-400 hover:text-white"><RotateCcw size={15}/> Reiniciar</button></div><p className="text-xs leading-relaxed text-slate-400">Probá la secuencia con respuestas de ejemplo. El contacto simulado empieza sin etiquetas ni campos. Las condiciones de texto se simulan por coincidencia literal; la IA simula que no encuentra respuesta, el catálogo y los tiempos no consultan servicios reales.</p>{state?.trail.map((line, index) => <p key={index} className="whitespace-pre-wrap rounded-lg border border-white/5 bg-slate-800/70 p-3 text-sm text-slate-200">{line}</p>)}{!state || state.waiting ? <form className="flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); run(); }}><input className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" placeholder={state?.waiting ? 'Respondé como contacto' : 'Mensaje de entrada (opcional)'} value={text} onChange={event => setText(event.target.value)} required={state?.waiting}/><button type="submit" className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white"><Play size={15}/>{state?.waiting ? 'Responder' : 'Simular'}</button></form> : <p className="text-sm font-semibold text-emerald-300">Fin de la simulación</p>}</section>;
}
