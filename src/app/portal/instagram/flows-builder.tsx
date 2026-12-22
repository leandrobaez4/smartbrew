'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowLeft, Check, CircleAlert, Clock, GitBranch, Hand, MessageSquare, Plus, Tag, Trash2, Workflow } from 'lucide-react';
import { flowNodeTargets, flowTemplates, newFlowGraph, type FlowGraph, type FlowNode } from '@/lib/flow-engine-graph';
import { saveFlow } from './flows-actions';
import { FlowPreview } from './flows-preview';
import { FlowMediaPicker } from './flow-media-picker';

export type BuilderFlow = { id: string; title: string; draft: FlowGraph; enabled: boolean; updatedAt: string; version: number | null };
const input = 'w-full rounded-lg border border-slate-700 bg-[#10121d] px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none';
const button = 'inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50';
const primary = `${button} border-indigo-500 bg-indigo-600 hover:bg-indigo-500`;
const labels = { message: 'Mensaje', wait: 'Esperar respuesta', condition: 'Condición', delay: 'Demora', tag: 'Etiqueta', handoff: 'Atención humana', close: 'Cerrar conversación', ai: 'Respuesta con IA', product: 'Producto asociado' };
const icons = { message: MessageSquare, wait: MessageSquare, condition: GitBranch, delay: Clock, tag: Tag, handoff: Hand, close: Check, ai: Workflow, product: Tag };

function describe(node: FlowNode) {
  switch (node.type) {
    case 'message': return [node.text, node.quickReplies?.length ? `Opciones: ${node.quickReplies.join(' · ')}` : '', node.urlButtons?.length ? `Enlaces: ${node.urlButtons.map(item => item.title).join(' · ')}` : ''].filter(Boolean).join('\n');
    case 'wait': return node.field ? `Guardar en ${node.field}` : 'Continúa con el próximo DM';
    case 'condition': return node.source === 'tag' ? `Si tiene la etiqueta ${node.value}` : node.source === 'field' ? `Si ${node.field || 'campo'} = ${node.value}` : `Si la respuesta coincide con ${node.value}`;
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
    case 'delay': return { id, type, minutes: 5, next: null };
    case 'tag': return { id, type, tag: 'interesado', next: null };
    case 'handoff': return { id, type };
    case 'close': return { id, type };
    case 'ai': return { id, type, next: null };
    case 'product': return { id, type, next: null };
  }
}

export function FlowBuilder({ flow, connectionId, workspaceId, canManage }: { flow: BuilderFlow | null; connectionId: string; workspaceId: string; canManage: boolean }) {
  const [title, setTitle] = useState(flow?.title ?? 'Nueva automatización');
  const [graph, setGraph] = useState<FlowGraph>(flow?.draft ?? newFlowGraph());
  const [id, setId] = useState(flow?.id ?? '');
  const [updatedAt, setUpdatedAt] = useState(flow?.updatedAt ?? '');
  const [enabled, setEnabled] = useState(flow?.enabled ?? false);
  const [selected, setSelected] = useState(graph.start);
  const [preview, setPreview] = useState(false);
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
    setGraph(current => ({ ...current, nodes: current.nodes.filter(item => item.id !== selected).map(item => {
      if (item.type === 'condition') return { ...item, yes: item.yes === selected ? null : item.yes, no: item.no === selected ? null : item.no };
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
    <div className="flex flex-wrap items-center justify-between gap-3"><Link className="inline-flex items-center gap-2 text-sm text-slate-300 hover:text-white" href="/portal/instagram?view=flows"><ArrowLeft size={16} /> Automatizaciones</Link><span className="rounded-full border border-slate-700 px-3 py-1.5 text-xs text-slate-300">{enabled ? 'Publicada' : flow?.version ? 'Pausada' : 'Borrador'}</span></div>
    <fieldset disabled={!editable} className="space-y-5 disabled:opacity-80">
      <div className="grid gap-3 rounded-xl border border-white/10 bg-[#191b2a] p-4 md:grid-cols-[1fr_auto]"><label className="space-y-2 text-xs font-semibold text-slate-400">Nombre del flujo<input className={input} value={title} onChange={event => setTitle(event.target.value)} maxLength={120} /></label>{!id && <label className="space-y-2 text-xs font-semibold text-slate-400">Partir de una plantilla<select className={input} defaultValue="" onChange={event => { if (event.target.value) applyTemplate(Number(event.target.value) - 1); }}><option value="">Sin plantilla</option>{flowTemplates.map((item, idx) => <option value={idx + 1} key={item.title}>{item.title}</option>)}</select></label>}</div>
      <div className="rounded-xl border border-indigo-400/25 bg-[#1d2038] p-4"><div className="mb-4 flex items-center gap-2 text-sm font-bold text-indigo-300"><Workflow size={19} /> Disparador</div><div className="grid gap-3 md:grid-cols-3">
        <label className="space-y-2 text-xs text-slate-300">Origen<select className={input} value={graph.trigger.kind} onChange={event => { const kind = event.target.value as 'DM' | 'COMMENT'; setGraph({ ...newFlowGraph(kind), trigger: { ...newFlowGraph(kind).trigger } }); setSelected('welcome'); }}><option value="DM">Mensaje directo</option><option value="COMMENT">Comentario de publicación</option></select></label>
        <label className="space-y-2 text-xs text-slate-300">Coincidencia<select className={input} value={graph.trigger.mode} onChange={event => updateTrigger({ mode: event.target.value as FlowGraph['trigger']['mode'] })}><option value="smart">Palabra inteligente</option><option value="exact">Exacta</option><option value="contains">Contiene</option><option value="word">Palabra completa</option><option value="starts">Empieza con</option>{graph.trigger.kind === 'DM' && <option value="intent">Intención con IA</option>}<option value="any">Cualquier mensaje o emoji</option>{graph.trigger.storyReply && <option value="emoji">Solo emojis</option>}</select></label>
        {!['any', 'emoji'].includes(graph.trigger.mode) && <label className="space-y-2 text-xs text-slate-300">{graph.trigger.mode === 'intent' ? 'Intención' : graph.trigger.storyReply ? 'Palabras o frases (separadas por coma)' : 'Palabra o frase'}<input className={input} value={graph.trigger.keyword} onChange={event => updateTrigger({ keyword: event.target.value })} maxLength={80} /></label>}
        {graph.trigger.kind === 'DM' && <><label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={Boolean(graph.trigger.storyReply)} onChange={event => updateTrigger({ storyReply: event.target.checked, mediaId: null, ...(!event.target.checked && graph.trigger.mode === 'emoji' ? { mode: 'any' } : {}) })} /> Solo respuestas a historias</label>{graph.trigger.storyReply && <div className="space-y-2"><label className="space-y-2 text-xs text-slate-300">ID de historia (opcional)<input className={input} value={graph.trigger.mediaId ?? ''} onChange={event => updateTrigger({ mediaId: event.target.value || null })} /></label><FlowMediaPicker kind="stories" value={graph.trigger.mediaId ?? ''} onChange={id => updateTrigger({ mediaId: id })} disabled={!editable}/></div>}</>}
        {graph.trigger.kind === 'COMMENT' && <><div className="space-y-2"><label className="space-y-2 text-xs text-slate-300">ID de publicación (opcional)<input className={input} placeholder="Todas las publicaciones propias" value={graph.trigger.mediaId ?? ''} onChange={event => updateTrigger({ mediaId: event.target.value || null })} /></label><FlowMediaPicker kind="posts" value={graph.trigger.mediaId ?? ''} onChange={id => updateTrigger({ mediaId: id })} disabled={!editable}/></div><label className="space-y-2 text-xs text-slate-300 md:col-span-2">Respuesta pública opcional<input className={input} value={graph.trigger.publicReply ?? ''} onChange={event => updateTrigger({ publicReply: event.target.value || null })} /></label></>}
      </div>{graph.trigger.kind === 'COMMENT' && <p className="mt-3 text-xs text-slate-400">Un comentario habilita una sola respuesta privada inicial. Para continuar creá un flujo que se active cuando la persona escriba un DM.</p>}</div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(280px,1fr)]">
        <div className="min-h-[360px] rounded-xl border border-slate-700 bg-[#111420] p-5 [background-image:radial-gradient(#33374c_1px,transparent_1px)] [background-size:20px_20px]">
          <div className="mx-auto flex max-w-md flex-col items-stretch"><div className="rounded-xl border border-indigo-400/40 bg-indigo-500/15 p-3 text-center text-sm font-semibold text-indigo-300">Inicio · {graph.trigger.kind === 'DM' ? graph.trigger.storyReply ? 'Respuesta a historia' : 'Mensaje directo' : 'Comentario'}</div><ArrowDown className="mx-auto my-2 text-slate-500" size={18} />
            {graph.nodes.map((item, index) => { const Icon = icons[item.type]; return <div key={item.id} className="space-y-2"><button type="button" onClick={() => setSelected(item.id)} className={`w-full rounded-xl border bg-[#1a1d2c] p-4 text-left ${selected === item.id ? 'border-indigo-400 ring-2 ring-indigo-500/20' : 'border-slate-700 hover:border-slate-500'}`}><span className="flex items-center gap-2 text-sm font-semibold text-white"><Icon size={18} className="text-indigo-300" /> {index + 1}. {labels[item.type]}</span><span className="mt-2 block whitespace-pre-wrap break-words text-xs text-slate-400">{describe(item)}</span><span className="mt-3 block text-[11px] text-indigo-300">{item.type === 'condition' ? `Sí → ${lookup(item.yes)} · No → ${lookup(item.no)}` : flowNodeTargets(item).map(target => `→ ${lookup(target)}`).join(' ')}</span></button>{index < graph.nodes.length - 1 && <ArrowDown size={16} className="mx-auto text-slate-500" />}</div>; })}
          </div>
          {graph.trigger.kind === 'DM' && <div className="mt-5 flex flex-wrap justify-center gap-2">{(Object.keys(labels) as FlowNode['type'][]).filter(type => type !== 'product').map(type => <button type="button" className={button} disabled={graph.nodes.length >= 20} onClick={() => add(type)} key={type}><Plus size={13} />{labels[type]}</button>)}</div>}
        </div>
        <div className="space-y-4 rounded-xl border border-white/10 bg-[#191b2a] p-4">
          {node ? <><div className="flex items-center justify-between"><h3 className="font-semibold text-white">{labels[node.type]}</h3>{node.id !== graph.start && <button type="button" className="text-rose-300" aria-label="Eliminar paso" onClick={remove}><Trash2 size={18} /></button>}</div>
            {graph.trigger.kind === 'COMMENT' && <label className="block space-y-2 text-xs text-slate-300">Tipo de respuesta<select className={input} value={node.type} onChange={event => { const newNode = makeNode(event.target.value as 'message' | 'product', node.id); setGraph(current => ({ ...current, nodes: [newNode] })); }}><option value="message">Mensaje de texto</option><option value="product">Producto asociado</option></select></label>}
            {node.type === 'message' && <>
              <label className="block space-y-2 text-xs text-slate-300">Texto y enlaces de respuesta<textarea className={input} rows={5} value={node.text} onChange={event => updateNode({ text: event.target.value })} maxLength={node.urlButtons?.length ? 619 : 900} /></label>
              {graph.trigger.kind === 'DM' && <>
                {!node.urlButtons?.length && <label className="block space-y-2 text-xs text-slate-300">Respuestas rápidas (hasta 4, una por línea)<textarea className={input} rows={3} defaultValue={node.quickReplies?.join('\n') ?? ''} key={node.id} onBlur={event => updateNode({ quickReplies: event.target.value.split('\n').map(value => value.trim()).filter(Boolean) })} /><span className="block text-slate-500">Máximo 20 caracteres por opción y debe continuar a un paso Esperar respuesta.</span></label>}
                <div className="space-y-3 rounded-lg border border-slate-700 p-3">
                  <div className="flex items-center justify-between gap-2"><h4 className="text-sm font-semibold text-slate-200">Botones con enlace</h4><button type="button" className={button} disabled={(node.urlButtons?.length ?? 0) >= 3 || Boolean(node.quickReplies?.length)} onClick={() => updateNode({ urlButtons: [...(node.urlButtons ?? []), { title: '', url: '' }] })}><Plus size={14}/> Agregar enlace</button></div>
                  <p className="text-xs text-slate-400">Hasta 3 botones que abren sitios web HTTPS desde Instagram. El clic no inicia otro paso del flujo. El mensaje completo puede tener hasta 640 caracteres.</p>
                  {node.urlButtons?.map((link, index) => <div key={index} className="space-y-2 rounded-lg border border-white/10 p-3"><div className="flex items-center justify-between gap-2 text-xs text-slate-400">Enlace {index + 1}<button type="button" aria-label={`Quitar enlace ${index + 1}`} onClick={() => updateNode({ urlButtons: node.urlButtons?.filter((_, i) => i !== index) })} className="text-rose-300"><Trash2 size={16}/></button></div><label className="block space-y-1 text-xs text-slate-300">Texto del botón<input className={input} value={link.title} maxLength={20} placeholder="Ver producto" onChange={event => updateNode({ urlButtons: node.urlButtons?.map((item, i) => i === index ? { ...item, title: event.target.value } : item) })}/></label><label className="block space-y-1 text-xs text-slate-300">URL HTTPS<input className={input} value={link.url} type="url" maxLength={2048} placeholder="https://..." onChange={event => updateNode({ urlButtons: node.urlButtons?.map((item, i) => i === index ? { ...item, url: event.target.value } : item) })}/></label><label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={link.trackClicks ?? false} onChange={event => updateNode({ urlButtons: node.urlButtons?.map((item, i) => i === index ? { ...item, trackClicks: event.target.checked } : item) })}/> Medir clics de este enlace</label></div>)}
                </div>
              </>}
            </>}
            {node.type === 'wait' && <label className="block space-y-2 text-xs text-slate-300">Campo de contacto (opcional)<input className={input} placeholder="email, consulta, interes" value={node.field ?? ''} onChange={event => updateNode({ field: event.target.value || undefined })} /></label>}
            {node.type === 'condition' && <><label className="block space-y-2 text-xs text-slate-300">Qué evaluar<select className={input} value={node.source ?? 'message'} onChange={event => updateNode({ source: event.target.value as 'message' | 'tag' | 'field', field: undefined })}><option value="message">Última respuesta</option><option value="tag">Etiqueta del contacto</option><option value="field">Campo personalizado</option></select></label>{node.source === 'field' && <label className="block space-y-2 text-xs text-slate-300">Nombre del campo<input className={input} value={node.field ?? ''} onChange={event => updateNode({ field: event.target.value || undefined })}/></label>}<label className="block space-y-2 text-xs text-slate-300">{node.source === 'tag' ? 'Etiqueta requerida' : node.source === 'field' ? 'Valor del campo (exacto)' : 'Respuesta esperada'}<input className={input} value={node.value} onChange={event => updateNode({ value: event.target.value })} /></label><label className="block space-y-2 text-xs text-slate-300">Si coincide{options(node.yes, yes => updateNode({ yes }))}</label><label className="block space-y-2 text-xs text-slate-300">Si no coincide{options(node.no, no => updateNode({ no }))}</label></>}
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
    <div className="flex flex-wrap items-center gap-2"><button type="button" className={button} onClick={() => setPreview(!preview)}>{preview ? 'Cerrar vista previa' : 'Vista previa'}</button>{canManage && <><button type="button" className={button} disabled={pending} onClick={() => submit('draft')}>Guardar borrador</button><button type="button" className={primary} disabled={pending} onClick={() => submit('publish')}>Publicar versión</button>{enabled && <button type="button" className={button} disabled={pending} onClick={() => submit('pause')}>Pausar</button>}</>}</div>
    {preview && <FlowPreview key={JSON.stringify(graph)} graph={graph} />}
    {message && <div role="status" className="flex items-center gap-2 rounded-lg border border-indigo-500/30 bg-indigo-500/10 p-3 text-sm text-indigo-200">{message.includes('No pudimos') ? <CircleAlert size={18} /> : <Check size={18} />}{message}</div>}
  </div>;
}
