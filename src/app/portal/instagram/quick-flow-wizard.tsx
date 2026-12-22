'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ArrowLeft, ArrowRight, Camera, Check, ExternalLink, Link2, MessageCircle, Plus, Trash2 } from 'lucide-react';
import { type FlowGraph, validateFlowGraph } from '@/lib/flow-engine-graph';
import { saveFlow } from './flows-actions';
import { FlowMediaPicker } from './flow-media-picker';
import { validInstagramButtonTitle, validInstagramButtonUrl } from '@/lib/instagram-message-buttons';

export type QuickTemplate = 'story-links' | 'comment-links' | 'default-dm';
const definitions = {
  'story-links': { title: 'Respuesta a historias', description: 'Respondé a quien interactúe con una de tus historias.', target: 'historias' },
  'comment-links': { title: 'Enlaces desde comentarios', description: 'Enviá un mensaje privado cuando alguien comente una publicación.', target: 'publicaciones' },
  'default-dm': { title: 'Respuesta general de DM', description: 'Respondé a los mensajes que no activen una regla específica.', target: 'mensajes' },
};
const input = 'w-full rounded-lg border border-slate-700 bg-[#11131f] px-3 py-2.5 text-sm text-white outline-none focus:border-indigo-400';
const secondary = 'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/5 disabled:opacity-50';
const primary = 'inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50';
const steps = ['Origen', 'Disparador', 'Respuesta'];
type Destination = { title: string; url: string; trackClicks?: boolean };

function validLink(link: Destination) {
  return validInstagramButtonTitle(link.title) && validInstagramButtonUrl(link.url);
}

export function QuickFlowWizard({ connectionId, workspaceId, template }: { connectionId: string; workspaceId: string; template: QuickTemplate }) {
  const config = definitions[template];
  const comment = template === 'comment-links';
  const story = template === 'story-links';
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState(config.title);
  const [specific, setSpecific] = useState(false);
  const [mediaId, setMediaId] = useState('');
  const [matching, setMatching] = useState<'any' | 'smart' | 'emoji'>(comment ? 'smart' : 'any');
  const [keyword, setKeyword] = useState(comment ? 'info' : '');
  const [text, setText] = useState('¡Gracias por escribirnos!');
  const [publicReply, setPublicReply] = useState('');
  const [links, setLinks] = useState<Destination[]>([]);
  const [message, setMessage] = useState('');
  const [pending, startTransition] = useTransition();
  const configuredLinks = links.map(link => ({ title: link.title.trim(), url: link.url.trim(), trackClicks: link.trackClicks === true }));
  const outputText = comment ? [text.trim(), ...configuredLinks.map(link => `${link.title}: ${link.url}`)].join('\n') : text.trim();
  const graph: FlowGraph = {
    trigger: { kind: comment ? 'COMMENT' : 'DM', mode: matching, keyword: matching === 'smart' ? keyword.trim() : '', mediaId: specific ? mediaId.trim() : null, storyReply: story, publicReply: comment ? publicReply.trim() || null : null },
    start: 'response',
    nodes: [{ id: 'response', type: 'message', text: outputText, next: null, ...(!comment && configuredLinks.length ? { urlButtons: configuredLinks } : {}) }],
  };
  const validOrigin = Boolean(title.trim()) && (!specific || /^\d{1,32}$/.test(mediaId.trim()));
  const validTrigger = matching !== 'smart' || Boolean(keyword.trim());
  const validResponse = Boolean(text.trim()) && configuredLinks.every(validLink) && (template === 'default-dm' || configuredLinks.length > 0);
  const validation = validateFlowGraph(graph);

  function changeLink(index: number, patch: Partial<Destination>) { setLinks(current => current.map((link, i) => i === index ? { ...link, ...patch } : link)); }
  function save(operation: 'draft' | 'publish') {
    if (!validOrigin || !validTrigger || !validResponse || !validation.graph) {
      setMessage(validation.error || 'Completá los campos. Agregá al menos un enlace si elegiste una plantilla de enlaces; cada enlace necesita una etiqueta y una URL HTTPS válida.');
      return;
    }
    const form = new FormData();
    Object.entries({ title, id: '', updatedAt: '', workspaceId, connectionId, operation, graph: JSON.stringify(validation.graph) }).forEach(([key, value]) => form.set(key, value));
    startTransition(async () => {
      const result = await saveFlow(form);
      setMessage(result.message);
      if (result.ok && result.id) { router.push(`/portal/instagram?view=flows&flow=${result.id}`); router.refresh(); }
    });
  }

  return <div className="space-y-5">
    <Link href="/portal/instagram?view=flows" className="inline-flex items-center gap-2 text-sm text-indigo-300 hover:text-white"><ArrowLeft size={16} /> Volver a plantillas</Link>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-2xl font-semibold text-white">{config.title}</h2><p className="mt-1 text-sm text-slate-400">{config.description}</p></div><Link href={`/portal/instagram?view=flows&flow=new&template=${template}&advanced=1`} className={secondary}>Editor avanzado</Link></div>
    <ol className="grid grid-cols-3 overflow-hidden rounded-xl border border-white/10 bg-[#171925]">{steps.map((label, i) => <li key={label} className={`flex items-center gap-2 border-b-2 px-3 py-3 text-sm ${i === step ? 'border-indigo-400 bg-indigo-500/10 text-indigo-200' : 'border-transparent text-slate-400'}`}><span className={`grid size-6 shrink-0 place-items-center rounded-full ${i < step ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/5'}`}>{i < step ? <Check size={14}/> : i + 1}</span>{label}</li>)}</ol>
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <section className="space-y-5 rounded-2xl border border-white/10 bg-[#191b2a] p-5 sm:p-7">
        {step === 0 && <><h3 className="text-lg font-semibold">¿Dónde actúa la automatización?</h3><label className="block space-y-2 text-sm text-slate-300">Nombre del flujo<input className={input} value={title} onChange={event => setTitle(event.target.value)} maxLength={120}/></label>{template !== 'default-dm' ? <fieldset className="space-y-3"><label className="flex cursor-pointer items-center gap-3 rounded-xl border border-white/10 p-4 text-sm"><input type="radio" checked={!specific} onChange={() => { setSpecific(false); setMediaId(''); }}/><span>Todas las {config.target} propias</span></label><label className="flex cursor-pointer items-center gap-3 rounded-xl border border-white/10 p-4 text-sm"><input type="radio" checked={specific} onChange={() => setSpecific(true)}/><span>Una {story ? 'historia' : 'publicación o reel'} específica</span></label>{specific && <label className="block space-y-2 text-sm text-slate-300">ID de {story ? 'historia' : 'publicación'}<input className={input} value={mediaId} onChange={event => setMediaId(event.target.value)} inputMode="numeric" placeholder="ID de Instagram"/></label>}{specific && <FlowMediaPicker kind={story ? 'stories' : 'posts'} value={mediaId} onChange={setMediaId} disabled={pending}/>}</fieldset> : <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/8 p-4 text-sm text-indigo-200">Mensajes directos de Instagram. Las reglas y disparadores específicos mantienen su prioridad.</div>}</>}
        {step === 1 && <><h3 className="text-lg font-semibold">¿Qué interacción inicia la respuesta?</h3><fieldset className="space-y-3"><label className="flex cursor-pointer items-center gap-3 rounded-xl border border-white/10 p-4 text-sm"><input type="radio" checked={matching === 'any'} onChange={() => setMatching('any')}/> Cualquier {comment ? 'comentario' : story ? 'respuesta o emoji' : 'mensaje'} con texto</label><label className="flex cursor-pointer items-center gap-3 rounded-xl border border-white/10 p-4 text-sm"><input type="radio" checked={matching === 'smart'} onChange={() => setMatching('smart')}/> Una palabra, frase o variante reconocida</label>{story && <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-white/10 p-4 text-sm"><input type="radio" checked={matching === 'emoji'} onChange={() => setMatching('emoji')}/> Solo respuestas con emoji</label>}{matching === 'smart' && <label className="block space-y-2 text-sm text-slate-300">Palabra clave<input className={input} value={keyword} onChange={event => setKeyword(event.target.value)} maxLength={80} placeholder="info"/><span className="block text-xs text-slate-400">{story ? 'Separá palabras o emojis con comas. Por ejemplo: info, precio, 🔥.' : 'Por ejemplo, «info» reconoce abreviaturas y consultas similares.'}</span></label>}</fieldset></>}
        {step === 2 && <><h3 className="text-lg font-semibold">Prepará el mensaje privado</h3><label className="block space-y-2 text-sm text-slate-300">Texto de respuesta<textarea className={input} value={text} onChange={event => setText(event.target.value)} rows={5} maxLength={900}/></label><div className="space-y-3"><div className="flex items-center justify-between gap-2"><h4 className="font-medium text-slate-200">Enlaces {comment ? 'en el mensaje' : 'con botón'}</h4><button type="button" disabled={links.length === 3} className={secondary} onClick={() => setLinks(current => [...current, { title: '', url: '' }])}><Plus size={16}/> Añadir enlace</button></div>{links.map((link, i) => <div className="grid gap-2 rounded-xl border border-white/10 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto]" key={i}><label className="space-y-1 text-xs text-slate-400">Etiqueta<input className={input} value={link.title} maxLength={20} onChange={event => changeLink(i, { title: event.target.value })} placeholder="Ver oferta"/></label><label className="space-y-1 text-xs text-slate-400">URL HTTPS<input className={input} value={link.url} onChange={event => changeLink(i, { url: event.target.value })} placeholder="https://tu-tienda..."/></label><button type="button" aria-label={`Quitar enlace ${i + 1}`} onClick={() => setLinks(current => current.filter((_, index) => index !== i))} className="self-end rounded-lg p-3 text-rose-300 hover:bg-white/5"><Trash2 size={17}/></button>{!comment && <label className="flex items-center gap-2 text-xs text-slate-300 sm:col-span-3"><input type="checkbox" checked={link.trackClicks === true} onChange={event => changeLink(i, { trackClicks: event.target.checked })}/> Medir clics de forma agregada</label>}</div>)}</div>{comment && <label className="block space-y-2 text-sm text-slate-300">Respuesta pública opcional<textarea className={input} rows={2} value={publicReply} onChange={event => setPublicReply(event.target.value)} maxLength={900} placeholder="¡Te enviamos un mensaje!"/></label>}</>}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4"><button type="button" onClick={() => { setStep(current => current - 1); setMessage(''); }} disabled={step === 0 || pending} className={secondary}><ArrowLeft size={16}/> Atrás</button>{step < 2 ? <button type="button" disabled={step === 0 ? !validOrigin : !validTrigger} className={primary} onClick={() => { setStep(current => current + 1); setMessage(''); }}>Siguiente <ArrowRight size={16}/></button> : <div className="flex flex-wrap gap-2"><button type="button" disabled={pending} className={secondary} onClick={() => save('draft')}>Guardar borrador</button><button type="button" disabled={pending} className={primary} onClick={() => save('publish')}>Publicar automatización</button></div>}</div>
        {message && <p role="status" className="rounded-lg border border-indigo-400/20 bg-indigo-500/10 p-3 text-sm text-indigo-100">{message}</p>}
      </section>
      <aside className="space-y-3 rounded-2xl border border-white/10 bg-[#151724] p-5"><div className="flex items-center gap-2 text-sm font-medium text-slate-300"><Camera size={17} className="text-indigo-300"/> Vista previa</div><div className="overflow-hidden rounded-2xl border border-slate-700 bg-[#11131f]"><div className="flex items-center gap-2 border-b border-white/10 bg-[#222536] px-4 py-3 text-sm"><span className="grid size-8 place-items-center rounded-full bg-indigo-500/20 text-indigo-200"><MessageCircle size={17}/></span>Instagram Direct</div><div className="min-h-64 space-y-3 p-4"><div className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-indigo-600/90 px-3 py-2 text-sm text-white">{matching === 'emoji' ? '🔥' : matching === 'any' ? (story ? '🙌 Me interesa' : '¡Hola!') : keyword || 'Palabra clave'}</div><div className="max-w-[94%] overflow-hidden rounded-2xl rounded-bl-sm bg-[#25283a]"><p className="whitespace-pre-wrap break-words px-3 py-2.5 text-sm text-slate-200">{comment ? outputText : text || 'Tu respuesta'}</p>{!comment && links.map((link, i) => <div key={i} className="flex items-center justify-center gap-1.5 border-t border-white/10 px-3 py-2 text-sm text-indigo-300"><Link2 size={14}/>{link.title || 'Etiqueta'}<ExternalLink size={12}/></div>)}</div></div></div><p className="text-xs leading-relaxed text-slate-500">Simulación. Publicá el flujo para responder a las interacciones que reciba la cuenta conectada.</p></aside>
    </div>
  </div>;
}
