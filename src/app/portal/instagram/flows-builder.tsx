'use client';

import { useReducer, useState, useTransition } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, CircleAlert, Clock, GitBranch, Hand, MessageSquare, Plus, Redo2, Shuffle, Tag, Trash2, Undo2, Workflow } from 'lucide-react';
import { flowNodeTargets, flowTemplates, newFlowGraph, type FlowGraph, type FlowNode } from '@/lib/flow-engine-graph';
import { saveFlow } from './flows-actions';
import { FlowPreview } from './flows-preview';
import { FlowMediaPicker } from './flow-media-picker';
import { FlowsCanvas } from './flows-canvas';

export type BuilderFlow = { id: string; title: string; draft: FlowGraph; enabled: boolean; updatedAt: string; version: number | null; nextMediaId?: string | null };
const input = 'w-full rounded-lg border border-slate-700 bg-white px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none';
const button = 'inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50';
const primary = `${button} border-indigo-500 bg-indigo-600 hover:bg-indigo-500`;
const labels = { message: 'Mensaje', wait: 'Esperar respuesta', condition: 'Condición', randomizer: 'Distribución A/B', delay: 'Demora', tag: 'Etiqueta', handoff: 'Atención humana', close: 'Cerrar conversación', ai: 'Respuesta con IA', product: 'Producto asociado' };
const icons = { message: MessageSquare, wait: MessageSquare, condition: GitBranch, randomizer: Shuffle, delay: Clock, tag: Tag, handoff: Hand, close: Check, ai: Workflow, product: Tag };

function describe(node: FlowNode) {
  switch (node.type) {
    case 'message': return [node.text, node.quickReplies?.length ? `Opciones: ${node.quickReplies.join(' · ')}` : '', node.urlButtons?.length ? `Enlaces: ${node.urlButtons.map(item => item.title).join(' · ')}` : ''].filter(Boolean).join('\n');
    case 'wait': return node.field ? `Guardar en ${node.field}` : 'Continúa con el próximo DM';
    case 'condition': return node.source === 'tag' ? `Si tiene la etiqueta ${node.value}` : node.source === 'field' ? `Si ${node.field || 'campo'} = ${node.value}` : `Si la respuesta coincide con ${node.value}`;
    case 'randomizer': return node.paths.map((path, index) => `${index + 1}: ${path.weight}%`).join(' · ');
    case 'delay': return `${node.minutes} min`;
    case 'tag': return `${node.operation === 'remove' ? 'Quitar' : 'Agregar'} etiqueta ${node.tag}`;
    case 'handoff': return 'Pausa el bot y abre el contacto en Inbox';
    case 'close': return 'Cierra la conversación y termina el flujo';
    case 'ai': return 'Busca una respuesta aprobada en la base de conocimiento';
    case 'product': return 'Envía datos del producto vinculado a la publicación';
  }
}

function makeNode(type: FlowNode['type'], id: string): FlowNode {
  switch (type) {
    case 'message': return { id, type, text: 'Escribí tu respuesta aquí.', next: null };
    case 'wait': return { id, type, next: null };
    case 'condition': return { id, type, value: 'sí', yes: null, no: null };
    case 'randomizer': return { id, type, paths: [{ weight: 50, next: null }, { weight: 50, next: null }], sticky: true };
    case 'delay': return { id, type, minutes: 5, next: null };
    case 'tag': return { id, type, tag: 'interesado', next: null };
    case 'handoff': return { id, type };
    case 'close': return { id, type };
    case 'ai': return { id, type, next: null };
    case 'product': return { id, type, next: null };
  }
}

type GraphUpdate = FlowGraph | ((graph: FlowGraph) => FlowGraph);
type GraphHistory = { previous: FlowGraph[]; graph: FlowGraph; next: FlowGraph[] };
type HistoryAction = { type: 'edit'; update: GraphUpdate } | { type: 'undo' | 'redo' };

function graphHistory(history: GraphHistory, action: HistoryAction): GraphHistory {
  if (action.type === 'undo') {
    const graph = history.previous.at(-1);
    return graph ? { previous: history.previous.slice(0, -1), graph, next: [history.graph, ...history.next] } : history;
  }
  if (action.type === 'redo') {
    const graph = history.next[0];
    return graph ? { previous: [...history.previous, history.graph].slice(-50), graph, next: history.next.slice(1) } : history;
  }
  if (action.type !== 'edit') return history;
  const graph = typeof action.update === 'function' ? action.update(history.graph) : action.update;
  if (JSON.stringify(graph) === JSON.stringify(history.graph)) return history;
  return { previous: [...history.previous, history.graph].slice(-50), graph, next: [] };
}

export function FlowBuilder({ flow, connectionId, workspaceId, canManage }: { flow: BuilderFlow | null; connectionId: string; workspaceId: string; canManage: boolean }) {
  const [title, setTitle] = useState(flow?.title ?? 'Nueva automatización');
  const [history, dispatch] = useReducer(graphHistory, flow?.draft ?? newFlowGraph(), graph => ({ previous: [], graph, next: [] }));
  const { graph } = history;
  const setGraph = (update: GraphUpdate) => dispatch({ type: 'edit', update });
  const [id, setId] = useState(flow?.id ?? '');
  const [updatedAt, setUpdatedAt] = useState(flow?.updatedAt ?? '');
  const [enabled, setEnabled] = useState(flow?.enabled ?? false);
  const [selectedId, setSelected] = useState(graph.start);
  const selected = graph.nodes.some(item => item.id === selectedId) ? selectedId : graph.start;
  const [message, setMessage] = useState('');
  const [pending, startTransition] = useTransition();
  const node = graph.nodes.find(item => item.id === selected);
  const editable = canManage && !pending;
  const updateTrigger = (change: Partial<FlowGraph['trigger']>) => setGraph(current => ({ ...current, trigger: { ...current.trigger, ...change } }));
  const updateNode = (change: Partial<FlowNode>) => setGraph(current => ({ ...current, nodes: current.nodes.map(item => item.id === selected ? { ...item, ...change } as FlowNode : item) }));
  const lookup = (reference: string | null) => reference ? labels[graph.nodes.find(item => item.id === reference)?.type ?? 'message'] : 'Fin';
  function applyTemplate(index: number) {
    const template = flowTemplates[index];
    if (!template) return;
    setTitle(template.title); setGraph(structuredClone(template.graph)); setSelected(template.graph.start); setMessage('Plantilla cargada. Personalizala antes de publicar.');
  }
  function add(type: FlowNode['type']) {
    const newNode = makeNode(type, `step_${crypto.randomUUID().slice(0, 8)}`);
    setGraph(current => ({ ...current, nodes: [...current.nodes.map(item => item.id === selected && 'next' in item && !item.next ? { ...item, next: newNode.id } : item), newNode] }));
    setSelected(newNode.id);
  }
  function remove() {
    if (selected === graph.start) return;
    setGraph(current => ({ ...current, layout: current.layout && Object.fromEntries(Object.entries(current.layout).filter(([id]) => id !== selected)), nodes: current.nodes.filter(item => item.id !== selected).map(item => {
      if (item.type === 'condition') return { ...item, yes: item.yes === selected ? null : item.yes, no: item.no === selected ? null : item.no };
      if (item.type === 'randomizer') return { ...item, paths: item.paths.map(path => path.next === selected ? { ...path, next: null } : path) };
      if (item.type === 'ai') return { ...item, next: item.next === selected ? null : item.next, fallback: item.fallback === selected ? null : item.fallback };
      return 'next' in item && item.next === selected ? { ...item, next: null } : item;
    }) }));
    setSelected(graph.start);
  }
  function submit(operation: string) {
    const data = new FormData();
    Object.entries({ title, id, updatedAt, connectionId, workspaceId, operation, graph: JSON.stringify(graph) }).forEach(([key, value]) => data.set(key, value));
    startTransition(async () => {
      const result = await saveFlow(data);
      setMessage(result.message);
      if (result.ok) {
        setId(result.id ?? id); setUpdatedAt(result.updatedAt ?? updatedAt);
        if (operation === 'publish') setEnabled(true);
        if (operation === 'pause') setEnabled(false);
      }
    });
  }
  const options = (value: string | null, change: (value: string | null) => void) => <select className={input} value={value ?? ''} onChange={event => change(event.target.value || null)}><option value="">Terminar</option>{graph.nodes.filter(item => item.id !== selected).map(item => <option value={item.id} key={item.id}>{graph.nodes.indexOf(item) + 1}. {labels[item.type]}</option>)}</select>;

  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><Link className="inline-flex items-center gap-2 text-sm text-slate-300 hover:text-indigo-400" href="/portal/instagram?view=flows"><ArrowLeft size={16} /> Automatizaciones</Link><div className="flex flex-wrap items-center gap-2"><span className="rounded-full border border-slate-700 px-3 py-1.5 text-xs text-slate-300">{enabled ? 'Publicada' : flow?.version ? 'Pausada' : 'Borrador'}</span>{canManage && <><button type="button" className={button} disabled={pending} onClick={() => submit('draft')}>Guardar borrador</button><button type="button" className={primary} disabled={pending} onClick={() => submit('publish')}>Publicar</button>{enabled && <button type="button" className={button} disabled={pending} onClick={() => submit('pause')}>Pausar</button>}</>}</div></div>
    {message && <div role="status" className="flex items-center gap-2 rounded-lg border border-indigo-500/30 bg-indigo-500/10 p-3 text-sm text-indigo-200">{message.includes('No pudimos') ? <CircleAlert size={18} /> : <Check size={18} />}{message}</div>}
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
    <fieldset disabled={!editable} className="min-w-0 space-y-4 disabled:opacity-80">
      <div className="flex flex-wrap items-center gap-2"><button type="button" className={button} disabled={!history.previous.length} onClick={() => dispatch({ type: 'undo' })}><Undo2 size={16}/> Deshacer</button><button type="button" className={button} disabled={!history.next.length} onClick={() => dispatch({ type: 'redo' })}><Redo2 size={16}/> Rehacer</button><span className="text-xs text-slate-400">Últimos 50 cambios del constructor.</span></div>
      <div className="grid gap-3 rounded-xl border border-white/10 bg-white p-4 md:grid-cols-[1fr_auto]"><label className="space-y-2 text-xs font-semibold text-slate-400">Nombre del flujo<input className={input} value={title} onChange={event => setTitle(event.target.value)} maxLength={120} /></label>{!id && <label className="space-y-2 text-xs font-semibold text-slate-400">Partir de una plantilla<select className={input} defaultValue="" onChange={event => { if (event.target.value) applyTemplate(Number(event.target.value) - 1); }}><option value="">Sin plantilla</option>{flowTemplates.map((item, idx) => <option value={idx + 1} key={item.title}>{item.title}</option>)}</select></label>}</div>
      <details open className="rounded-xl border border-indigo-400/25 bg-[var(--flow-soft)] p-4"><summary className="mb-3 cursor-pointer text-sm font-semibold text-indigo-300">Cuándo empieza <span className="font-normal text-slate-400">· {graph.trigger.kind === 'LIVE_COMMENT' ? 'Comentario en vivo' : graph.trigger.kind === 'COMMENT' ? 'Comentario' : graph.trigger.storyReply ? 'Historia' : 'Mensaje directo'}</span></summary><div className="grid gap-3 md:grid-cols-3">
        <label className="space-y-2 text-xs text-slate-300">Origen<select className={input} value={graph.trigger.kind} onChange={event => { const kind = event.target.value as FlowGraph['trigger']['kind']; setGraph({ ...newFlowGraph(kind), trigger: { ...newFlowGraph(kind).trigger } }); setSelected('welcome'); }}><option value="DM">Mensaje directo</option><option value="COMMENT">Comentario de publicación</option><option value="LIVE_COMMENT">Comentario en vivo</option></select></label>
        <label className="space-y-2 text-xs text-slate-300">Coincidencia<select className={input} value={graph.trigger.mode} onChange={event => updateTrigger({ mode: event.target.value as FlowGraph['trigger']['mode'] })}><option value="smart">Palabra inteligente</option><option value="exact">Exacta</option><option value="contains">Contiene</option><option value="word">Palabra completa</option><option value="starts">Empieza con</option>{graph.trigger.kind === 'DM' && <option value="intent">Intención con IA</option>}<option value="any">{graph.trigger.kind === 'LIVE_COMMENT' ? 'Cualquier comentario' : 'Cualquier mensaje o emoji'}</option>{graph.trigger.storyReply && <option value="emoji">Solo emojis</option>}</select></label>
        {!['any', 'emoji'].includes(graph.trigger.mode) && <label className="space-y-2 text-xs text-slate-300">{graph.trigger.mode === 'intent' ? 'Intención' : graph.trigger.storyReply || graph.trigger.mode === 'smart' ? 'Palabras o frases (separadas por coma)' : 'Palabra o frase'}<input className={input} value={graph.trigger.keyword} onChange={event => updateTrigger({ keyword: event.target.value })} maxLength={80} /></label>}
        {graph.trigger.kind === 'DM' && <><label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={Boolean(graph.trigger.storyReply)} onChange={event => updateTrigger({ storyReply: event.target.checked, mediaId: null, ...(!event.target.checked && graph.trigger.mode === 'emoji' ? { mode: 'any' } : {}) })} /> Solo respuestas a historias</label>{graph.trigger.storyReply && <div className="space-y-2"><label className="space-y-2 text-xs text-slate-300">ID de historia (opcional)<input className={input} value={graph.trigger.mediaId ?? ''} onChange={event => updateTrigger({ mediaId: event.target.value || null })} /></label><FlowMediaPicker kind="stories" value={graph.trigger.mediaId ?? ''} onChange={id => updateTrigger({ mediaId: id })} disabled={!editable}/></div>}</>}
        {graph.trigger.kind === 'COMMENT' && <><div className="space-y-2"><label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={Boolean(graph.trigger.nextPost)} onChange={event => updateTrigger({ nextPost: event.target.checked, mediaId: null })}/> Próxima publicación o reel</label>{graph.trigger.nextPost ? <div className="space-y-2 text-xs text-slate-400"><p>Al publicar esta versión, esperará la primera publicación posterior que Instagram devuelva. Se vinculará al verificar un comentario coincidente.</p>{flow?.nextMediaId && <p className="text-indigo-200">Versión publicada vinculada a {flow.nextMediaId}. Publicar una nueva versión iniciará otra espera.</p>}</div> : <><label className="space-y-2 text-xs text-slate-300">ID de publicación (opcional)<input className={input} placeholder="Todas las publicaciones propias" value={graph.trigger.mediaId ?? ''} onChange={event => updateTrigger({ mediaId: event.target.value || null })} /></label><FlowMediaPicker kind="posts" value={graph.trigger.mediaId ?? ''} onChange={id => updateTrigger({ mediaId: id })} disabled={!editable}/></>}</div><label className="space-y-2 text-xs text-slate-300 md:col-span-2">Respuesta pública opcional<input className={input} value={graph.trigger.publicReply ?? ''} onChange={event => updateTrigger({ publicReply: event.target.value || null })} /></label></>}
      </div>{graph.trigger.kind === 'COMMENT' && <p className="mt-3 text-xs text-slate-400">Un comentario habilita una sola respuesta privada inicial. Para continuar creá un flujo que se active cuando la persona escriba un DM.</p>}{graph.trigger.kind === 'LIVE_COMMENT' && <p className="mt-3 text-xs text-slate-400">Se envía un solo mensaje privado durante la transmisión. Podés incluir enlaces en el texto. Si Instagram ya estaba conectado, pedile al propietario que actualice la recepción desde Configuración, en Mi Instagram.</p>}</details>
      <div className="grid gap-4 2xl:grid-cols-[minmax(0,1.2fr)_minmax(260px,1fr)]">
        <div className="min-w-0 rounded-xl border border-slate-700 bg-white p-3">
          <FlowsCanvas graph={graph} selected={selected} select={setSelected} editable={editable} updateLayout={layout => setGraph(current => ({ ...current, layout }))} renderNode={(item, index) => { const Icon = icons[item.type]; return <><span className="flex items-center gap-2 text-sm font-semibold text-white"><Icon size={18} className="text-indigo-300 shrink-0"/> {index + 1}. {labels[item.type]}</span><span className="mt-2 line-clamp-2 break-words text-xs text-slate-400">{describe(item)}</span><span className="mt-auto line-clamp-1 text-[11px] text-indigo-300">{item.type === 'condition' ? `Sí → ${lookup(item.yes)} · No → ${lookup(item.no)}` : flowNodeTargets(item).map(target => `→ ${lookup(target)}`).join(' ')}</span></>; }}/>
          {graph.trigger.kind === 'DM' && <div className="mt-3 flex items-center gap-2"><Plus size={18} className="text-indigo-400"/><select aria-label="Agregar paso" className={input} value="" disabled={graph.nodes.length >= 20} onChange={event => { if (event.target.value) add(event.target.value as FlowNode['type']); }}><option value="">Agregar paso al flujo…</option>{(Object.keys(labels) as FlowNode['type'][]).filter(type => type !== 'product').map(type => <option key={type} value={type}>{labels[type]}</option>)}</select></div>}
        </div>
        <div className="min-w-0 space-y-4 rounded-xl border border-white/10 bg-white p-4">
          {node ? <><div className="flex items-center justify-between"><div><p className="text-xs text-slate-400">Paso seleccionado</p><h3 className="font-semibold text-white">{labels[node.type]}</h3></div>{node.id !== graph.start && <button type="button" className="text-rose-300" aria-label="Eliminar paso" onClick={remove}><Trash2 size={18} /></button>}</div>
            {graph.trigger.kind === 'COMMENT' && <label className="block space-y-2 text-xs text-slate-300">Tipo de respuesta<select className={input} value={node.type} onChange={event => { const newNode = makeNode(event.target.value as 'message' | 'product', node.id); setGraph(current => ({ ...current, layout: undefined, nodes: [newNode] })); }}><option value="message">Mensaje de texto</option><option value="product">Producto asociado</option></select></label>}
            {node.type === 'message' && <>
              <label className="block space-y-2 text-xs text-slate-300">Texto y enlaces de respuesta<textarea className={input} rows={5} value={node.text} onChange={event => updateNode({ text: event.target.value })} maxLength={node.urlButtons?.length ? 619 : 900} /></label>
              {graph.trigger.kind === 'DM' && <>
                {!node.urlButtons?.length && <details className="rounded-lg border border-slate-700 p-3" open={Boolean(node.quickReplies?.length) || undefined}><summary className="cursor-pointer text-sm font-semibold text-slate-200">Respuestas rápidas <span className="font-normal text-slate-400">({node.quickReplies?.length ?? 0})</span></summary><div className="mt-3 space-y-2">{node.quickReplies?.map((reply, index) => <div key={index} className="flex items-center gap-2"><input className={input} aria-label={`Respuesta rápida ${index + 1}`} value={reply} maxLength={20} onChange={event => updateNode({ quickReplies: node.quickReplies?.map((item, i) => i === index ? event.target.value : item) })}/><button type="button" className="text-rose-300" aria-label={`Quitar respuesta ${index + 1}`} onClick={() => updateNode({ quickReplies: node.quickReplies?.filter((_, i) => i !== index) })}><Trash2 size={16}/></button></div>)}<button type="button" className={button} disabled={(node.quickReplies?.length ?? 0) >= 4} onClick={() => updateNode({ quickReplies: [...(node.quickReplies ?? []), ''] })}><Plus size={14}/> Agregar opción</button><p className="text-xs text-slate-500">Hasta 4 opciones de 20 caracteres. Conectá un paso Esperar respuesta.</p></div></details>}
                <details className="rounded-lg border border-slate-700 p-3" open={Boolean(node.urlButtons?.length) || undefined}><summary className="cursor-pointer text-sm font-semibold text-slate-200">Botones con enlace <span className="font-normal text-slate-400">({node.urlButtons?.length ?? 0})</span></summary><div className="mt-3 space-y-3">
                  <div className="flex items-center justify-end gap-2"><button type="button" className={button} disabled={(node.urlButtons?.length ?? 0) >= 3 || Boolean(node.quickReplies?.length)} onClick={() => updateNode({ urlButtons: [...(node.urlButtons ?? []), { title: '', url: '' }] })}><Plus size={14}/> Agregar enlace</button></div>
                  <p className="text-xs text-slate-400">Hasta 3 botones que abren sitios web HTTPS desde Instagram. El clic no inicia otro paso del flujo. El mensaje completo puede tener hasta 640 caracteres.</p>
                  {node.urlButtons?.map((link, index) => <div key={index} className="space-y-2 rounded-lg border border-white/10 p-3"><div className="flex items-center justify-between gap-2 text-xs text-slate-400">Enlace {index + 1}<button type="button" aria-label={`Quitar enlace ${index + 1}`} onClick={() => updateNode({ urlButtons: node.urlButtons?.filter((_, i) => i !== index) })} className="text-rose-300"><Trash2 size={16}/></button></div><label className="block space-y-1 text-xs text-slate-300">Texto del botón<input className={input} value={link.title} maxLength={20} placeholder="Ver producto" onChange={event => updateNode({ urlButtons: node.urlButtons?.map((item, i) => i === index ? { ...item, title: event.target.value } : item) })}/></label><label className="block space-y-1 text-xs text-slate-300">URL HTTPS<input className={input} value={link.url} type="url" maxLength={2048} placeholder="https://..." onChange={event => updateNode({ urlButtons: node.urlButtons?.map((item, i) => i === index ? { ...item, url: event.target.value } : item) })}/></label><label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={link.trackClicks ?? false} onChange={event => updateNode({ urlButtons: node.urlButtons?.map((item, i) => i === index ? { ...item, trackClicks: event.target.checked } : item) })}/> Medir clics de este enlace</label></div>)}
                </div></details>
              </>}
            </>}
            {node.type === 'wait' && <label className="block space-y-2 text-xs text-slate-300">Campo de contacto (opcional)<input className={input} placeholder="email, consulta, interes" value={node.field ?? ''} onChange={event => updateNode({ field: event.target.value || undefined })} /></label>}
            {node.type === 'condition' && <><label className="block space-y-2 text-xs text-slate-300">Qué evaluar<select className={input} value={node.source ?? 'message'} onChange={event => updateNode({ source: event.target.value as 'message' | 'tag' | 'field', field: undefined })}><option value="message">Última respuesta</option><option value="tag">Etiqueta del contacto</option><option value="field">Campo personalizado</option></select></label>{node.source === 'field' && <label className="block space-y-2 text-xs text-slate-300">Nombre del campo<input className={input} value={node.field ?? ''} onChange={event => updateNode({ field: event.target.value || undefined })}/></label>}<label className="block space-y-2 text-xs text-slate-300">{node.source === 'tag' ? 'Etiqueta requerida' : node.source === 'field' ? 'Valor del campo (exacto)' : 'Respuesta esperada'}<input className={input} value={node.value} onChange={event => updateNode({ value: event.target.value })} /></label><label className="block space-y-2 text-xs text-slate-300">Si coincide{options(node.yes, yes => updateNode({ yes }))}</label><label className="block space-y-2 text-xs text-slate-300">Si no coincide{options(node.no, no => updateNode({ no }))}</label></>}
            {node.type === 'randomizer' && <div className="space-y-3"><p className="text-xs text-slate-300">Distribuí contactos entre 2 y 5 variaciones. La suma debe ser 100% y cada destino debe ser distinto.</p><label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={node.sticky ?? false} onChange={event => updateNode({ sticky: event.target.checked })}/> Mantener el mismo grupo para cada contacto</label>{node.paths.map((path, index) => <div key={index} className="space-y-2 rounded-lg border border-slate-700 p-3"><div className="flex items-center gap-2"><label className="flex-1 text-xs text-slate-300">Variación {index + 1} (%)<input type="number" min={1} max={100} value={path.weight} className={input} onChange={event => updateNode({ paths: node.paths.map((item, i) => i === index ? { ...item, weight: Number(event.target.value) } : item) })}/></label>{node.paths.length > 2 && <button type="button" className="text-rose-300" aria-label={`Quitar variación ${index + 1}`} onClick={() => updateNode({ paths: node.paths.filter((_, i) => i !== index) })}><Trash2 size={16}/></button>}</div>{options(path.next, next => updateNode({ paths: node.paths.map((item, i) => i === index ? { ...item, next } : item) }))}</div>)}<div className="flex items-center justify-between"><span className={`text-xs ${node.paths.reduce((sum, item) => sum + item.weight, 0) === 100 ? 'text-emerald-300' : 'text-amber-300'}`}>Total {node.paths.reduce((sum, item) => sum + item.weight, 0)}%</span><button type="button" className={button} disabled={node.paths.length >= 5} onClick={() => updateNode({ paths: [...node.paths, { weight: 1, next: null }] })}><Plus size={14}/> Variación</button></div></div>}
            {node.type === 'delay' && <label className="block space-y-2 text-xs text-slate-300">Minutos de espera<input type="number" className={input} min={1} max={720} value={node.minutes} onChange={event => updateNode({ minutes: Number(event.target.value) })} /></label>}
            {node.type === 'tag' && <><label className="block space-y-2 text-xs text-slate-300">Acción<select className={input} value={node.operation ?? 'add'} onChange={event => updateNode({ operation: event.target.value as 'add' | 'remove' })}><option value="add">Agregar etiqueta</option><option value="remove">Quitar etiqueta</option></select></label><label className="block space-y-2 text-xs text-slate-300">Etiqueta<input className={input} value={node.tag} maxLength={40} onChange={event => updateNode({ tag: event.target.value })} /></label></>}
            {node.type === 'ai' && <><p className="text-sm text-slate-300">Usa las respuestas autorizadas de tu sección de IA.</p><label className="block space-y-2 text-xs text-slate-300">Si no encuentra respuesta adecuada{options(node.fallback ?? null, fallback => updateNode({ fallback }))}</label></>}
            {node.type === 'close' && <p className="text-sm text-slate-300">Marca como cerrada y leída la conversación en Inbox; el flujo finaliza.</p>}
            {node.type === 'handoff' && <p className="text-sm text-slate-300">Pausa las respuestas automáticas de este contacto y deja abierta su conversación para una persona.</p>}
            {node.type === 'product' && <p className="text-sm text-slate-300">Usa los datos del catálogo vinculado al ID de publicación. Si no existe un producto asociado, el flujo termina.</p>}
            {'next' in node && graph.trigger.kind === 'DM' && <label className="block space-y-2 text-xs text-slate-300">Siguiente paso{options(node.next, next => updateNode({ next }))}</label>}
          </> : null}
        </div>
      </div>
    </fieldset>
    <div className="min-w-0 xl:sticky xl:top-4"><FlowPreview graph={graph} selected={selected}/></div>
    </div>
  </div>;
}
