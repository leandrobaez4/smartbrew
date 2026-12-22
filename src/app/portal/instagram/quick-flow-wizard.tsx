'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Check, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { FlowMediaPicker } from './flow-media-picker';
import { QuickFlowPreview, type PreviewTab } from './quick-flow-preview';
import { buildQuickCampaign, type QuickCampaign } from '@/lib/flow-quick-campaign';
import type { FlowMediaItem } from '@/lib/flow-media';
import type { GuidedTemplatePreset } from '@/lib/flow-templates';
import { saveQuickCampaign } from './quick-campaign-actions';

export type QuickTemplate = QuickCampaign['template'];
const definitions = {
  'story-links': { title: 'Respuesta a historias', description: 'Respondé a quien interactúe con una de tus historias.', target: 'historias' },
  'comment-links': { title: 'Enlaces desde comentarios', description: 'Enviá un mensaje privado cuando alguien comente una publicación.', target: 'publicaciones' },
  'live-reply': { title: 'Responder durante un vivo', description: 'Compartí información por privado a quienes comentan durante tus transmisiones.', target: 'vivos' },
  'default-dm': { title: 'Respuesta general de DM', description: 'Atendé las consultas que recibís por mensaje directo.', target: 'mensajes' },
};
const input = 'w-full rounded-lg border border-slate-700 bg-white px-3 py-2.5 text-sm text-white outline-none focus:border-[var(--flow-primary)] focus:ring-2 focus:ring-[var(--flow-accent-line)]';
const secondary = 'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/5 disabled:opacity-50';
const primary = 'inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50';
const field = 'block space-y-2 text-sm font-medium text-slate-300';
const card = 'space-y-3 rounded-xl border border-[var(--flow-line)] p-4';
const makeCode = () => `QUIERO-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
const consentPrompt = '¿Querés compartir tu correo electrónico para recibir más información sobre esta consulta?';
const reminder = { minutes: 60, text: '¿Te podemos ayudar con algo más?' };
type Target = 'all' | 'specific' | 'next';
type Step = 'source' | 'trigger' | 'opening' | 'response';

function Choice({ selected, onSelect, title, description, name }: { selected: boolean; onSelect: () => void; title: string; description: string; name: string }) {
  return <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${selected ? 'border-[var(--flow-primary)] bg-[var(--flow-soft)]' : 'border-[var(--flow-line)] hover:border-[var(--flow-accent-line)]'}`}><input type="radio" name={name} checked={selected} onChange={onSelect} className="mt-0.5 shrink-0"/><span><span className="block text-sm font-semibold text-white">{title}</span><span className="mt-1 block text-xs leading-relaxed text-slate-400">{description}</span></span></label>;
}

function Toggle({ checked, onChange, title, description, children }: { checked: boolean; onChange: (value: boolean) => void; title: string; description: string; children?: ReactNode }) {
  return <div className={card}><label className="flex cursor-pointer items-start gap-3"><input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} className="mt-1 shrink-0"/><span><span className="block text-sm font-semibold text-white">{title}</span><span className="mt-1 block text-xs leading-relaxed text-slate-400">{description}</span></span></label>{checked && children && <div className="space-y-3 border-t border-[var(--flow-line)] pt-3">{children}</div>}</div>;
}

export function QuickFlowWizard({ connectionId, workspaceId, template, templateId = template, preset }: { connectionId: string; workspaceId: string; template: QuickTemplate; templateId?: string; preset?: GuidedTemplatePreset }) {
  const config = definitions[template];
  const comment = template === 'comment-links';
  const story = template === 'story-links';
  const live = template === 'live-reply';
  const router = useRouter();
  const steps: { id: Step; label: string }[] = [...(comment || story ? [{ id: 'source' as const, label: 'Contenido' }] : []), { id: 'trigger', label: 'Disparador' }, ...(comment ? [{ id: 'opening' as const, label: 'Conversación' }] : []), { id: 'response', label: 'Respuesta' }];
  const [stepIndex, setStepIndex] = useState(0);
  const step = steps[stepIndex].id;
  const [title, setTitle] = useState(preset?.title ?? config.title);
  const [target, setTarget] = useState<Target>('all');
  const [mediaId, setMediaId] = useState('');
  const [media, setMedia] = useState<FlowMediaItem | null>(null);
  const [tab, setTab] = useState<PreviewTab>(live ? 'comments' : comment || story ? 'media' : 'conversation');
  const [matching, setMatching] = useState<QuickCampaign['matching']>(preset?.matching ?? (comment || live ? 'smart' : 'any'));
  const [keyword, setKeyword] = useState(preset?.keyword ?? (comment || live ? 'info' : ''));
  const [text, setText] = useState(preset?.text ?? '¡Gracias por escribirnos!');
  const [publicReplyEnabled, setPublicReplyEnabled] = useState(Boolean(preset?.publicReply));
  const [publicReply, setPublicReply] = useState(preset?.publicReply ?? '¡Gracias! Te enviamos un mensaje privado.');
  const [links, setLinks] = useState<QuickCampaign['links']>(preset?.buttonTitle || comment || story ? [{ title: preset?.buttonTitle ?? 'Ver más', url: '' }] : []);
  const [opening, setOpening] = useState<QuickCampaign['opening']>(preset?.opening && comment ? { text: '¡Gracias por tu interés!', code: '' } : null);
  const [capture, setCapture] = useState<QuickCampaign['capture']>(preset?.capture ? { prompt: consentPrompt } : null);
  const [followUp, setFollowUp] = useState<QuickCampaign['followUp']>(preset?.followUp ? reminder : null);
  const [message, setMessage] = useState('');
  const [pending, startTransition] = useTransition();
  const specific = target === 'specific';
  const canContinue = !live && (!comment || Boolean(opening));
  const configuredLinks = links.map(link => ({ ...link, title: link.title.trim(), url: link.url.trim(), trackClicks: canContinue && link.trackClicks === true }));
  const campaign: QuickCampaign = { template, title, mediaId: specific ? mediaId.trim() : null, nextPost: target === 'next', matching, keyword, text, publicReply: comment && publicReplyEnabled ? publicReply : '', links: configuredLinks, opening, capture: canContinue ? capture : null, followUp: canContinue ? followUp : null };
  const validation = buildQuickCampaign(campaign);
  const keywords = keyword.split(',').map(item => item.trim()).filter(Boolean);
  const validOrigin = Boolean(title.trim()) && (!specific || /^\d{1,32}$/.test(mediaId.trim()));
  const validTrigger = Boolean(title.trim()) && (matching !== 'smart' || keywords.length > 0);
  const validOpening = !opening || Boolean(opening.text.trim() && opening.code);
  const validConversation = validOpening && (!capture || !canContinue || Boolean(capture.prompt.trim())) && (!followUp || !canContinue || Boolean(followUp.text.trim()) && Number.isInteger(followUp.minutes) && followUp.minutes >= 1 && followUp.minutes <= 720);
  const canAdvance = step === 'source' ? validOrigin : step === 'trigger' ? validTrigger : step === 'opening' ? validOpening && (!publicReplyEnabled || Boolean(publicReply.trim())) : true;
  const exampleKeywords = story ? ['info', 'precio', 'link', '🔥'] : ['info', 'precio', 'link', 'quiero'];

  function selectKeyword(value: string) {
    const next = (keywords.includes(value) ? keywords.filter(item => item !== value) : [...keywords, value]).join(', ');
    if (next.length <= 80) setKeyword(next);
  }
  function changeLink(index: number, patch: Partial<QuickCampaign['links'][number]>) { setLinks(current => current.map((link, i) => i === index ? { ...link, ...patch } : link)); }
  function selectTarget(value: Target) { setTarget(value); setTab('media'); if (value !== 'specific') { setMediaId(''); setMedia(null); } }
  function toggleOpening(enabled: boolean) { setOpening(enabled ? { text: '¡Gracias por tu interés!', code: makeCode() } : null); if (!enabled) { setCapture(null); setFollowUp(null); } setTab('conversation'); }
  function goTo(index: number) {
    if (opening && !opening.code) setOpening({ ...opening, code: makeCode() });
    setStepIndex(index);
    const next = steps[index].id;
    setTab(next === 'source' ? 'media' : (comment || live) && next === 'trigger' ? 'comments' : 'conversation');
    setMessage('');
  }
  function save(operation: 'draft' | 'publish') {
    if (!validOrigin || !validTrigger || !validConversation || !validation.drafts) { setMessage(validation.error || 'Revisá las opciones.'); return; }
    const form = new FormData();
    Object.entries({ workspaceId, connectionId, operation, campaign: JSON.stringify(campaign) }).forEach(([key, value]) => form.set(key, value));
    startTransition(async () => {
      try {
        const result = await saveQuickCampaign(form);
        setMessage(result.message);
        if (result.ok && result.id) { router.push(result.folderId ? `/portal/instagram?view=flows&folder=${result.folderId}` : `/portal/instagram?view=flows&flow=${result.id}`); router.refresh(); }
      } catch { setMessage('No pudimos guardar la automatización. Volvé a intentar.'); }
    });
  }
  return <div className="space-y-5">
    <Link href="/portal/instagram?view=flows&category=all" className="inline-flex items-center gap-2 text-sm text-indigo-300 hover:text-white"><ArrowLeft size={16}/> Volver a plantillas</Link>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-2xl font-semibold text-white">{preset?.title ?? config.title}</h2><p className="mt-1 text-sm text-slate-400">{config.description}</p></div><Link href={`/portal/instagram?view=flows&flow=new&template=${encodeURIComponent(templateId)}&advanced=1`} className={secondary}>Editor avanzado</Link></div>
    <ol className={`grid overflow-hidden rounded-xl border border-[var(--flow-line)] bg-white ${steps.length === 4 ? 'grid-cols-2 sm:grid-cols-4' : steps.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>{steps.map((item, index) => <li key={item.id} className={`flex items-center gap-2 border-b-2 px-3 py-3 text-xs sm:text-sm ${index === stepIndex ? 'border-[var(--flow-primary)] bg-[var(--flow-soft)] font-semibold text-indigo-200' : 'border-transparent text-slate-400'}`} aria-current={index === stepIndex ? 'step' : undefined}><span className={`grid size-6 shrink-0 place-items-center rounded-full ${index < stepIndex ? 'bg-emerald-500/15 text-emerald-300' : 'bg-[var(--flow-neutral)]'}`}>{index < stepIndex ? <Check size={14}/> : index + 1}</span>{item.label}</li>)}</ol>
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <section className="min-w-0 space-y-5 rounded-2xl border border-[var(--flow-line)] bg-white p-5 sm:p-7"><fieldset disabled={pending} className="min-w-0 space-y-5">
        {(step === 'source' || step === 'trigger' && !comment && !story) && <label className={field}>Nombre de la automatización<input className={input} value={title} onChange={event => setTitle(event.target.value)} maxLength={100}/></label>}
        {step === 'source' && <><h3 className="text-lg font-semibold">¿Qué contenido activa la respuesta?</h3><fieldset className="space-y-3"><legend className="sr-only">Contenido de Instagram</legend><Choice name="media-target" selected={target === 'all'} onSelect={() => selectTarget('all')} title={`Todas las ${config.target} propias`} description="Usá la misma respuesta para todo el contenido."/><Choice name="media-target" selected={specific} onSelect={() => selectTarget('specific')} title={`Una ${story ? 'historia' : 'publicación o reel'} específica`} description="Elegí contenido de tu cuenta de Instagram."/>{specific && <div className="space-y-3 rounded-xl border border-[var(--flow-accent-line)] p-3"><FlowMediaPicker kind={story ? 'stories' : 'posts'} value={mediaId} onChange={setMediaId} onMediaChange={setMedia} disabled={pending}/><label className={field}>ID del contenido<input className={input} value={mediaId} onChange={event => { setMediaId(event.target.value); setMedia(null); }} inputMode="numeric" placeholder="ID de Instagram"/></label></div>}{comment && <Choice name="media-target" selected={target === 'next'} onSelect={() => selectTarget('next')} title="Próxima publicación o reel" description="Flow espera la primera publicación visible en Instagram posterior a activar esta campaña."/>}</fieldset></>}
        {step === 'trigger' && <>{live && <p className="rounded-xl border border-[var(--flow-accent-line)] bg-[var(--flow-soft)] px-4 py-3 text-sm leading-relaxed text-[var(--flow-primary)]">La automatización se activa con comentarios de tus vivos. Instagram solo permite enviar la respuesta privada mientras la transmisión continúa activa. Si ya tenías Instagram conectado, pedile al propietario del espacio que actualice la recepción desde Configuración, en Mi Instagram.</p>}<h3 className="text-lg font-semibold">{live ? '¿Qué comentario durante el vivo activa el mensaje?' : `¿Qué debe ${comment ? 'comentar' : 'escribir'} la persona?`}</h3><fieldset className="space-y-3"><legend className="sr-only">Coincidencia</legend><Choice name="matching" selected={matching === 'any'} onSelect={() => setMatching('any')} title={`Cualquier ${comment || live ? 'comentario' : story ? 'respuesta o emoji' : 'mensaje'}`} description="La interacción debe incluir texto o una reacción compatible."/><Choice name="matching" selected={matching === 'smart'} onSelect={() => setMatching('smart')} title="Palabras o frases" description="Coincidencia inteligente: reconoce consultas habituales y variantes de info, precio y link."/>{story && <Choice name="matching" selected={matching === 'emoji'} onSelect={() => setMatching('emoji')} title="Solo emojis" description="Se activa cuando la respuesta contiene únicamente emojis."/>}{matching === 'smart' && <div className="space-y-3 rounded-xl border border-[var(--flow-accent-line)] bg-[var(--flow-soft)] p-4"><label className={field}>Palabras o frases {story && 'o emojis'}<input className={input} value={keyword} onChange={event => setKeyword(event.target.value)} maxLength={80} placeholder="info, precio"/></label><div className="flex flex-wrap gap-2">{exampleKeywords.map(value => <button key={value} type="button" aria-pressed={keywords.includes(value)} onClick={() => selectKeyword(value)} className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${keywords.includes(value) ? 'border-[var(--flow-primary)] bg-indigo-600 text-white' : 'border-[var(--flow-accent-line)] bg-white text-indigo-300'}`}>{value}</button>)}</div><p className="text-xs leading-relaxed text-slate-400">Separá las opciones con comas. «Info» reconoce variantes como «info por favor» o «infoooo».</p></div>}</fieldset></>}
        {step === 'opening' && <><h3 className="text-lg font-semibold">De comentario a conversación</h3><Toggle checked={publicReplyEnabled} onChange={value => { setPublicReplyEnabled(value); setTab('comments'); }} title="Responder públicamente al comentario" description="Avisale que recibirá tu mensaje privado."><label className={field}>Respuesta pública<textarea className={input} rows={3} value={publicReply} onChange={event => setPublicReply(event.target.value)} maxLength={900}/></label></Toggle><Toggle checked={Boolean(opening)} onChange={toggleOpening} title="Pedir una respuesta antes de continuar" description="El primer mensaje privado invita a la persona a responder. Así podrá recibir botones, compartir email o continuar una conversación.">{opening && <><label className={field}>Mensaje inicial<textarea className={input} rows={3} value={opening.text} onChange={event => setOpening({ ...opening, text: event.target.value })} maxLength={850}/></label><div className="rounded-lg bg-[var(--flow-soft)] p-3"><p className="text-xs text-slate-400">Código que la persona debe responder</p><div className="mt-2 flex flex-wrap items-center justify-between gap-2"><code className="text-sm font-semibold text-indigo-300">{opening.code}</code><button type="button" className="inline-flex items-center gap-1 text-xs text-indigo-300" onClick={() => setOpening({ ...opening, code: makeCode() })}><RefreshCw size={13}/> Cambiar código</button></div></div><p className="text-xs text-slate-400">Flow crea dos automatizaciones conectadas por este código. Instagram permite continuar cuando la persona responde.</p></>}</Toggle>{!opening && <p className="rounded-xl bg-[var(--flow-neutral)] p-3 text-xs leading-relaxed text-slate-400">Sin mensaje inicial, enviamos una única respuesta privada con los enlaces como texto.</p>}</>}
        {step === 'response' && <>{live && <p className="rounded-xl bg-[var(--flow-neutral)] p-3 text-xs leading-relaxed text-[var(--flow-muted)]">Se envía un único mensaje privado. Si agregás enlaces, se incluyen como texto.</p>}<h3 className="text-lg font-semibold">¿Qué mensaje querés enviar?</h3><label className={field}>Mensaje privado<textarea className={input} rows={4} value={text} onChange={event => setText(event.target.value)} maxLength={canContinue && links.length ? 619 : 900}/></label><div className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-semibold">{canContinue ? 'Enlaces con botón' : 'Enlaces en el mensaje'}</h4><button type="button" className={secondary} disabled={links.length >= 3} onClick={() => setLinks(current => [...current, { title: '', url: '' }])}><Plus size={16}/> Añadir enlace</button></div>{!links.length && <p className="text-xs text-slate-400">Podés enviar solo el texto o añadir hasta tres enlaces.</p>}{links.map((link, index) => <div key={index} className="grid gap-3 rounded-xl border border-[var(--flow-line)] p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto]"><label className="space-y-1 text-xs text-slate-400">Etiqueta<input className={input} value={link.title} maxLength={20} onChange={event => changeLink(index, { title: event.target.value })} placeholder="Ver oferta"/></label><label className="space-y-1 text-xs text-slate-400">URL HTTPS<input className={input} type="url" value={link.url} onChange={event => changeLink(index, { url: event.target.value })} placeholder="https://tu-tienda.com"/></label><button type="button" aria-label={`Quitar enlace ${index + 1}`} onClick={() => setLinks(current => current.filter((_, i) => i !== index))} className="self-end rounded-lg p-3 text-rose-300 hover:bg-white/5"><Trash2 size={17}/></button>{canContinue && <label className="flex items-center gap-2 text-xs text-slate-300 sm:col-span-3"><input type="checkbox" checked={link.trackClicks === true} onChange={event => changeLink(index, { trackClicks: event.target.checked })}/> Medir clics de forma agregada</label>}</div>)}</div>{canContinue && <><Toggle checked={Boolean(capture)} onChange={value => setCapture(value ? { prompt: consentPrompt } : null)} title="Solicitar el email antes del mensaje" description="La persona decide si comparte su correo. Recibe la información igualmente si elige No.">{capture && <label className={field}>Pregunta de consentimiento<textarea className={input} rows={3} value={capture.prompt} onChange={event => setCapture({ prompt: event.target.value })} maxLength={900}/></label>}</Toggle><Toggle checked={Boolean(followUp)} onChange={value => setFollowUp(value ? reminder : null)} title="Enviar un mensaje de seguimiento" description="Se programa después de la respuesta y dentro de la ventana de mensajería de Instagram.">{followUp && <><label className={field}>Minutos de espera<input type="number" className={input} min={1} max={720} value={followUp.minutes} onChange={event => setFollowUp({ ...followUp, minutes: Number(event.target.value) })}/></label><label className={field}>Mensaje de seguimiento<textarea className={input} rows={3} value={followUp.text} onChange={event => setFollowUp({ ...followUp, text: event.target.value })} maxLength={900}/></label></>}</Toggle></>}</>}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--flow-line)] pt-4"><button type="button" disabled={stepIndex === 0 || pending} className={secondary} onClick={() => goTo(stepIndex - 1)}><ArrowLeft size={16}/> Atrás</button>{stepIndex < steps.length - 1 ? <button type="button" className={primary} disabled={!canAdvance || pending} onClick={() => goTo(stepIndex + 1)}>Siguiente <ArrowRight size={16}/></button> : <div className="flex flex-wrap gap-2"><button type="button" className={secondary} disabled={pending} onClick={() => save('draft')}>Guardar borrador</button><button type="button" className={primary} disabled={pending} onClick={() => save('publish')}>{pending ? 'Guardando…' : 'Publicar automatización'}</button></div>}</div>
        </fieldset>{message && <p role="status" className="rounded-lg border border-[var(--flow-accent-line)] bg-[var(--flow-soft)] p-3 text-sm text-indigo-300">{message}</p>}
      </section>
      <QuickFlowPreview campaign={campaign} target={target} media={media?.id === mediaId ? media : null} tab={tab} setTab={setTab}/>
    </div>
  </div>;
}
