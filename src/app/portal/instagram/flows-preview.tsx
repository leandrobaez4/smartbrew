'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUp, ChevronLeft, ExternalLink, MessageCircle, Play, RotateCcw, Smartphone } from 'lucide-react';
import { applyFlowTag, matchesContactCondition, pickFlowPath, validateFlowGraph, type FlowGraph, type FlowNode } from '@/lib/flow-engine-graph';
import { captureContactField } from '@/lib/flow-contact-fields';

function normalize(text: string) { return text.trim().normalize('NFKC').toLowerCase(); }
type PreviewContact = { tags: string[]; fields: Record<string, string> };
type PreviewMessage = { kind: 'contact' | 'system'; text: string } | { kind: 'message'; text: string; buttons?: { title: string; url: string }[]; replies?: string[] };
type PreviewState = { active: string | null; trail: PreviewMessage[]; waiting: boolean; field: string | null; contact: PreviewContact };

function advance(graph: FlowGraph, start: string | null, text: string, trail: PreviewMessage[] = [], inputContact: PreviewContact = { tags: [], fields: {} }): PreviewState {
  let next = start;
  let contact = { tags: [...inputContact.tags], fields: { ...inputContact.fields } };
  const log = [...trail];
  const note = (text: string) => log.push({ kind: 'system', text });
  for (let i = 0; next && i < graph.nodes.length; i++) {
    const node = graph.nodes.find(item => item.id === next);
    if (!node) break;
    if (node.type === 'wait') return { active: node.next, trail: log, waiting: true, field: node.field ?? null, contact };
    if (node.type === 'handoff') { note('Derivado a atención humana.'); next = null; }
    else if (node.type === 'close') { note('Conversación cerrada.'); next = null; }
    else if (node.type === 'condition') {
      const yes = node.source && node.source !== 'message' ? matchesContactCondition(node, contact) : normalize(text) === normalize(node.value);
      note(`Condición: ${yes ? 'sí' : 'no'}.`);
      next = yes ? node.yes : node.no;
    } else if (node.type === 'randomizer') {
      const chosen = pickFlowPath(node, node.sticky ? 0.5 : Math.random());
      note(`Variación simulada: ${chosen.index + 1}.`);
      next = chosen.next;
    } else {
      if (node.type === 'message') log.push({ kind: 'message', text: `Respuesta automática: ${node.text.trim()}`, buttons: node.urlButtons, replies: node.quickReplies });
      else if (node.type === 'delay') note(`Espera simulada: ${node.minutes} minutos.`);
      else if (node.type === 'tag') {
        contact = { ...contact, tags: applyFlowTag(contact.tags, node.tag, node.operation) };
        note(`${node.operation === 'remove' ? 'Etiqueta eliminada' : 'Etiqueta agregada'}: ${node.tag}.`);
      } else if (node.type === 'ai') {
        note('IA: sin respuesta en la base de conocimiento simulada.');
        next = node.fallback ?? null;
        continue;
      } else note('Consulta simulada al producto asociado.');
      next = node.next;
    }
  }
  return { active: null, trail: log, waiting: false, field: null, contact };
}

function PhoneFrame({ children, footer, revision }: { children: ReactNode; footer?: ReactNode; revision?: number }) {
  const messages = useRef<HTMLDivElement>(null);
  useEffect(() => { if (revision && messages.current) messages.current.scrollTop = messages.current.scrollHeight; }, [revision]);
  return <div className="mx-auto w-full max-w-[300px] rounded-[2.2rem] p-[7px] shadow-lg" style={{ background: '#070b0c', border: '1px solid #070b0c' }}>
    <div className="overflow-hidden rounded-[1.8rem]" style={{ background: '#f4f3e8', color: 'var(--flow-ink, #070b0c)' }}>
      <div className="flex items-center justify-center pb-2 pt-3"><span className="h-[5px] w-14 rounded-full" style={{ background: '#b7e6e8' }}/></div>
      <div className="flex items-center gap-2 border-b px-3 pb-3 pt-1" style={{ borderColor: 'var(--flow-line, #c5d4d4)' }}>
        <ChevronLeft size={18} color="var(--flow-muted, #526568)" aria-hidden="true"/>
        <div className="grid size-9 shrink-0 place-items-center rounded-full" style={{ background: 'var(--flow-soft, #e5f8f8)', color: 'var(--flow-primary, #086b73)' }}><MessageCircle size={19}/></div>
        <div><p className="text-xs font-bold">Tu cuenta</p><p className="text-[10px]" style={{ color: 'var(--flow-muted, #526568)' }}>Instagram · Conversación</p></div>
      </div>
      <div ref={messages} className="min-h-[280px] max-h-[370px] space-y-3 overflow-y-auto px-3 py-4" aria-live="polite">{children}</div>
      <div className="border-t p-3" style={{ borderColor: 'var(--flow-line, #c5d4d4)' }}>{footer ?? <div className="rounded-full px-3 py-2 text-[11px]" style={{ background: '#fff', color: 'var(--flow-muted, #526568)' }}>Mensaje…</div>}</div>
      <div className="flex justify-center pb-3"><span className="h-[4px] w-20 rounded-full" style={{ background: '#070b0c' }}/></div>
    </div>
  </div>;
}

function Bubble({ message, choose }: { message: PreviewMessage; choose?: (reply: string) => void }) {
  if (message.kind === 'system') return <p className="text-center text-[10px] leading-relaxed" style={{ color: 'var(--flow-muted, #526568)' }}>{message.text}</p>;
  if (message.kind === 'contact') return <div className="ml-auto max-w-[86%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md px-3 py-2.5 text-xs leading-relaxed" style={{ background: 'var(--flow-primary, #086b73)', color: '#fff' }}>{message.text}</div>;
  if (message.kind !== 'message') return null;
  return <div className="space-y-2"><div className="max-w-[94%] overflow-hidden rounded-2xl rounded-bl-md" style={{ background: 'var(--flow-soft, #e5f8f8)', color: 'var(--flow-ink, #070b0c)' }}><p className="whitespace-pre-wrap break-words px-3 py-2.5 text-xs leading-relaxed">{message.text || 'Escribí un mensaje'}</p>{message.buttons?.map((item, index) => <div key={index} className="flex items-center justify-center gap-1.5 border-t px-3 py-2 text-center text-[11px] font-semibold" style={{ borderColor: 'var(--flow-accent-line, #b7e6e8)', color: 'var(--flow-primary, #086b73)' }}>{item.title || 'Tu enlace'}<ExternalLink size={12}/></div>)}</div>{message.replies?.length ? <div className="flex flex-wrap gap-1.5">{message.replies.map((reply, index) => <button type="button" key={index} disabled={!choose} onClick={() => choose?.(reply)} className="rounded-full border px-2.5 py-1 text-[11px] font-semibold" style={{ borderColor: 'var(--flow-accent-line, #b7e6e8)', color: 'var(--flow-primary, #086b73)', background: '#fff' }}>{reply}</button>)}</div> : null}</div>;
}

function SelectedStep({ node, graph }: { node?: FlowNode; graph: FlowGraph }) {
  return <PhoneFrame>{graph.trigger.kind === 'LIVE_COMMENT' && <Bubble message={{ kind: 'system', text: 'Comentario durante una transmisión en vivo' }}/>} {graph.trigger.kind === 'COMMENT' && graph.trigger.publicReply && <Bubble message={{ kind: 'system', text: `Comentario público: ${graph.trigger.publicReply}` }}/>}<Bubble message={{ kind: 'contact', text: graph.trigger.keyword && !['any', 'emoji', 'intent'].includes(graph.trigger.mode) ? graph.trigger.keyword : graph.trigger.mode === 'emoji' ? '🔥' : '¡Hola!' }}/>{node?.type === 'message' ? <Bubble message={{ kind: 'message', text: node.text.trim() ? `Respuesta automática: ${node.text.trim()}` : '', buttons: node.urlButtons, replies: node.quickReplies }}/> : <Bubble message={{ kind: 'system', text: node?.type === 'ai' ? 'Se mostrará la respuesta de tu base de conocimiento.' : node?.type === 'product' ? 'Se enviarán los datos del producto vinculado.' : node?.type === 'wait' ? 'Esperando una respuesta del contacto.' : 'Este paso modifica el flujo de la conversación.' }}/>}</PhoneFrame>;
}

function Simulation({ graph }: { graph: FlowGraph }) {
  const result = validateFlowGraph(graph);
  const [text, setText] = useState('');
  const [state, setState] = useState<PreviewState | null>(null);
  if (result.error) return <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">{result.error}</p>;
  function run(value = text.trim()) {
    if (!result.graph) return;
    setState(current => {
      if (!current?.waiting) return advance(result.graph!, graph.start, value, value ? [{ kind: 'contact', text: value }] : []);
      if (!value) return current;
      const trail: PreviewMessage[] = [...current.trail, { kind: 'contact', text: value }];
      if (!current.field) return advance(result.graph!, current.active, value, trail, current.contact);
      const captured = captureContactField(current.field, value);
      if (!captured) return { ...current, trail: [...trail, { kind: 'system', text: 'El valor no es válido. Probá otra respuesta.' }] };
      const contact = { ...current.contact, fields: { ...current.contact.fields, [captured.key]: captured.value } };
      return advance(result.graph!, current.active, value, [...trail, { kind: 'system', text: `Campo guardado: ${captured.key}` }], contact);
    });
    setText('');
  }
  const lastMessageIndex = state?.trail.findLastIndex(item => item.kind === 'message');
  const canReply = !state || state.waiting;
  return <><PhoneFrame revision={state?.trail.length} footer={canReply ? <form className="flex gap-2" onSubmit={event => { event.preventDefault(); run(); }}><input aria-label="Mensaje de prueba" className="min-w-0 flex-1 rounded-full px-3 py-2 text-xs outline-none" style={{ background: '#fff', color: 'var(--flow-ink, #070b0c)' }} placeholder={state?.waiting ? 'Escribí una respuesta' : 'Mensaje inicial'} value={text} onChange={event => setText(event.target.value)} required={state?.waiting}/><button type="submit" title={state?.waiting ? 'Responder' : 'Iniciar simulación'} aria-label={state?.waiting ? 'Responder' : 'Iniciar simulación'} className="grid size-8 shrink-0 place-items-center rounded-full" style={{ background: 'var(--flow-primary, #086b73)', color: '#fff' }}>{state?.waiting ? <ArrowUp size={16}/> : <Play size={14}/>}</button></form> : <p className="text-center text-xs font-semibold" style={{ color: '#28785d' }}>Simulación finalizada</p>}>{state ? state.trail.map((item, index) => <Bubble key={index} message={item} choose={state.waiting && index === lastMessageIndex ? run : undefined}/>) : <div className="pt-14 text-center"><MessageCircle size={28} className="mx-auto mb-3" color="var(--flow-primary, #086b73)"/><p className="text-xs font-semibold">Probá la conversación</p><p className="mt-1 text-[11px]" style={{ color: 'var(--flow-muted, #526568)' }}>Ingresá un mensaje o presioná iniciar.</p></div>}</PhoneFrame><button type="button" onClick={() => { setState(null); setText(''); }} className="mx-auto inline-flex items-center gap-2 text-xs text-slate-400 hover:text-indigo-400"><RotateCcw size={14}/> Reiniciar prueba</button><p className="text-center text-[11px] leading-relaxed text-slate-400">Simulación local: coincidencia literal de texto, tiempos, catálogo e IA ilustrativos. No se envían mensajes.</p></>;
}

export function FlowPreview({ graph, selected }: { graph: FlowGraph; selected: string }) {
  const [tab, setTab] = useState<'step' | 'simulation'>('step');
  return <section className="space-y-4 rounded-xl border border-slate-700 bg-white p-4"><div className="flex items-center gap-2"><Smartphone size={19} className="text-indigo-400"/><h3 className="font-semibold text-white">Vista de teléfono</h3></div><div className="flex gap-1 rounded-lg bg-slate-800 p-1" role="group" aria-label="Modo de vista previa"><button type="button" aria-pressed={tab === 'step'} onClick={() => setTab('step')} className={`flex-1 rounded-md px-2 py-2 text-xs font-semibold ${tab === 'step' ? 'bg-indigo-600 text-white' : 'text-slate-400'}`}>Mensaje</button><button type="button" aria-pressed={tab === 'simulation'} onClick={() => setTab('simulation')} className={`flex-1 rounded-md px-2 py-2 text-xs font-semibold ${tab === 'simulation' ? 'bg-indigo-600 text-white' : 'text-slate-400'}`}>Probar flujo</button></div>{tab === 'step' ? <><SelectedStep graph={graph} node={graph.nodes.find(node => node.id === selected)}/><p className="text-center text-[11px] text-slate-400">Vista del paso seleccionado, actualizada al editar.</p></> : <Simulation key={JSON.stringify(graph)} graph={graph}/>}</section>;
}
