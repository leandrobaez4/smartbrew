import Link from 'next/link';
import { ArrowRight, Check, ChevronRight, CircleAlert, Camera, MessageCircle, MessageSquareText, Send, Sparkles, Workflow, Zap, Images, Link2, MessagesSquare, MousePointerClick } from 'lucide-react';
import { automationReadiness, card, displayDate, EmptyActivity, EventIcon, primaryButton, secondaryButton, StatusPill, type Connection } from './automation-panel';
import { dashboardHref } from './dashboard-shell';

export type EventGroup = { kind: string; status: string; _count: { _all: number } };

const number = new Intl.NumberFormat('es-AR');

export default function Overview({ connection, now, groups, review }: {
  connection: Connection | null;
  now: Date;
  groups: EventGroup[];
  review: boolean;
}) {
  const readiness = connection ? automationReadiness(connection, now) : null;
  const count = (predicate: (group: EventGroup) => boolean) => groups.reduce((total, group) => total + (predicate(group) ? group._count._all : 0), 0);
  const received = count(group => group.status !== 'DELETED');
  const sent = count(group => group.status === 'SENT');
  const pending = count(group => group.status === 'RECEIVED');
  const dm = count(group => group.kind === 'DM' && group.status !== 'DELETED');
  const comments = count(group => group.kind === 'COMMENT' && group.status !== 'DELETED');
  const steps = [
    { label: 'Conectá Instagram', description: 'Autorizá los permisos de tu perfil profesional.', complete: Boolean(readiness?.authorized), href: dashboardHref('settings') },
    { label: 'Habilitá la recepción', description: 'Recibí los mensajes y comentarios de tu cuenta.', complete: Boolean(readiness?.ready), href: dashboardHref('automations') },
    { label: 'Creá una automatización', description: 'Configurá una regla o un flujo.', complete: Boolean(readiness?.hasAutomation), href: review ? `${dashboardHref('automations')}#new-rule` : dashboardHref('flows') },
    { label: 'Activá las automatizaciones', description: 'Empezá a responder automáticamente.', complete: Boolean(readiness?.active), href: dashboardHref('automations') },
  ];
  const nextStep = steps.find(step => !step.complete);
  const completion = steps.filter(step => step.complete).length;
  const stats = [
    { label: 'Interacciones', value: number.format(received), note: 'Registradas en 30 días', icon: MessageCircle, color: 'bg-indigo-500/12 text-indigo-300' },
    { label: 'Respuestas aceptadas', value: number.format(sent), note: 'Confirmadas por Meta · 30 días', icon: Send, color: 'bg-emerald-500/10 text-emerald-300' },
    { label: 'Mensajes pendientes', value: number.format(pending), note: 'Sin respuesta registrada · 30 días', icon: CircleAlert, color: 'bg-amber-500/10 text-amber-300' },
    { label: 'Automatizaciones activas', value: number.format((readiness?.enabledRules ?? 0) + (readiness?.enabledFlows ?? 0)), note: 'Reglas y flujos publicados', icon: Workflow, color: 'bg-fuchsia-500/10 text-fuchsia-300' },
  ];
  return <>
    <section className="relative isolate overflow-hidden rounded-2xl border border-indigo-400/15 bg-gradient-to-br from-[#26254a] via-[#1d2038] to-[#151c2e] p-6 sm:p-8">
      <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-36 -z-10 size-96 rounded-full border-[52px] border-indigo-400/5" /><div aria-hidden="true" className="pointer-events-none absolute -right-7 -top-24 -z-10 size-72 rounded-full border border-indigo-400/10" />
      <div className="flex flex-wrap items-center justify-between gap-5"><div className="max-w-xl space-y-3">
        <div className="inline-flex items-center gap-2 text-sm font-medium text-indigo-200"><Sparkles className="size-4" />{readiness?.active ? 'Automatizaciones activas' : 'Tu espacio de automatización'}</div>
        <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">{readiness?.active ? 'Tu Instagram está listo para responder' : connection ? `Prepará @${connection.username} para responder` : 'Convertí conversaciones en oportunidades'}</h2>
        <p className="max-w-lg text-sm leading-relaxed text-slate-300">{readiness?.active ? 'Seguí el estado de tus mensajes y comentarios, y ajustá las respuestas de tu cuenta en cualquier momento.' : 'Configurá respuestas para los mensajes y comentarios de Instagram desde un único lugar.'}</p>
        {nextStep ? <Link href={nextStep.href} className={`${primaryButton} mt-1`}>{!connection ? 'Conectar Instagram' : nextStep.label}<ArrowRight className="size-4" /></Link> : <Link href={dashboardHref(review ? 'automations' : 'flows')} className={`${primaryButton} mt-1`}>Gestionar automatizaciones<ArrowRight className="size-4" /></Link>}
      </div><div aria-hidden="true" className="hidden shrink-0 items-center gap-3 pr-3 sm:flex"><div className="grid size-14 rotate-[-8deg] place-items-center rounded-2xl border border-indigo-300/20 bg-indigo-400/10 text-indigo-200"><Camera className="size-7" /></div><div className="w-10 border-t-2 border-dashed border-indigo-300/30" /><div className="grid size-16 place-items-center rounded-2xl bg-indigo-500 text-white shadow-xl shadow-indigo-500/30"><Zap className="size-8" /></div><div className="w-10 border-t-2 border-dashed border-indigo-300/30" /><div className="grid size-14 rotate-[8deg] place-items-center rounded-2xl border border-emerald-300/20 bg-emerald-500/10 text-emerald-300"><MessageCircle className="size-7" /></div></div></div>
    </section>
    {!review && <section aria-labelledby="quick-start-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 id="quick-start-heading" className="text-xl font-semibold text-white">Empezá a automatizar</h2><p className="mt-1 text-sm text-slate-400">Elegí una plantilla y personalizá el disparador y la respuesta.</p></div><Link href={dashboardHref('flows')} className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-300 hover:text-indigo-200">Todas las plantillas <ChevronRight size={16} /></Link></div>
      <div className="grid gap-4 md:grid-cols-3">{[
        { id: 'comment-links', title: 'De comentarios a consultas', description: 'Enviá información o un enlace a quienes comenten tus publicaciones.', icon: Link2, color: 'from-fuchsia-500/20 to-indigo-500/10 text-fuchsia-200' },
        { id: 'story-links', title: 'Historias que generan oportunidades', description: 'Respondé a historias con enlaces y continuá la conversación.', icon: Images, color: 'from-amber-500/20 to-rose-500/10 text-amber-200' },
        { id: 'default-dm', title: 'Respondé a cada mensaje', description: 'Prepará una respuesta general para consultas que no coincidan con otro flujo.', icon: MessagesSquare, color: 'from-emerald-500/20 to-cyan-500/10 text-emerald-200' },
      ].map(({ id, title, description, icon: Icon, color }) => <Link key={id} className="group rounded-2xl border border-white/8 bg-[#171925] p-4 transition hover:border-indigo-400/40" href={connection ? `/portal/instagram?view=flows&flow=new&template=${id}` : dashboardHref('settings')}><div className={`flex h-20 items-center justify-center rounded-xl bg-gradient-to-br ${color}`}><Icon className="size-9" /></div><h3 className="mt-4 font-semibold text-white">{title}</h3><p className="mt-2 min-h-10 text-sm text-slate-400">{description}</p><span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-indigo-300 group-hover:text-indigo-200">Usar plantilla <ArrowRight size={14} /></span></Link>)}</div>
    </section>}
    <section aria-label="Indicadores" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{stats.map(({ label, value, note, icon: Icon, color }) => <article key={label} className="min-w-0 rounded-2xl border border-white/8 bg-[#171925] p-5"><div className="flex items-center justify-between gap-2"><span className="text-sm font-medium text-slate-400">{label}</span><span className={`grid size-9 shrink-0 place-items-center rounded-xl ${color}`}><Icon className="size-[18px]" /></span></div><p className="mt-3 text-3xl font-semibold tabular-nums text-white">{value}</p><p className="mt-2 text-xs leading-relaxed text-slate-500">{note}</p></article>)}</section>
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <section className={card} aria-labelledby="recent-heading"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 id="recent-heading" className="text-lg font-semibold text-white">Actividad reciente</h2><p className="mt-1 text-sm text-slate-400">Últimas interacciones de Instagram</p></div><Link href={dashboardHref(review ? 'activity' : 'inbox')} className="inline-flex items-center gap-1.5 rounded-lg text-sm font-medium text-indigo-300 hover:text-indigo-200">Ver todo <ChevronRight className="size-4" /></Link></div>
        {!connection?.events.length ? <EmptyActivity username={connection?.username} /> : <div className="divide-y divide-white/7">{connection.events.slice(0, 5).map(event => <Link href={dashboardHref('activity')} key={event.id} className="flex items-center gap-3 rounded-lg px-1 py-3 hover:bg-white/3"><EventIcon kind={event.kind} /><div className="min-w-0 grow"><p className="truncate text-sm font-medium text-slate-200">{event.status === 'DELETED' ? 'Mensaje anulado' : event.text || 'Interacción sin texto'}</p><p className="mt-1 text-xs text-slate-500">{event.kind === 'DM' ? 'Mensaje directo' : 'Comentario'} · {displayDate(event.occurredAt)}</p></div><span className="hidden sm:inline-flex"><StatusPill status={event.status} /></span><ChevronRight className="size-4 shrink-0 text-slate-500 sm:hidden" /></Link>)}</div>}
      </section>
      <section className={card} aria-labelledby="setup-heading"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 id="setup-heading" className="text-lg font-semibold text-white">Configuración inicial</h2><p className="mt-1 text-sm text-slate-400">{completion === steps.length ? 'Todo listo para automatizar' : 'Completá estos pasos para empezar.'}</p></div><span className="rounded-lg bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold tabular-nums text-indigo-300">{completion} de {steps.length}</span></div>
        <div className="h-1.5 overflow-hidden rounded-full bg-white/8" role="progressbar" aria-label="Progreso de la configuración" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={completion}><div className="h-full rounded-full bg-indigo-400" style={{ width: `${completion / steps.length * 100}%` }} /></div>
        <ol className="space-y-2">{steps.map((step, index) => <li key={step.label}><Link href={step.href} className="flex items-center gap-3 rounded-xl border border-white/7 p-3 transition-colors hover:border-indigo-400/25 hover:bg-indigo-500/5"><span className={`grid size-8 shrink-0 place-items-center rounded-full border text-xs font-semibold ${step.complete ? 'border-emerald-500/15 bg-emerald-500/10 text-emerald-300' : 'border-white/12 bg-white/4 text-slate-400'}`}>{step.complete ? <Check className="size-4" /> : index + 1}</span><span className="min-w-0 grow"><span className="block text-sm font-medium text-slate-200">{step.label}</span><span className="mt-1 block text-xs leading-relaxed text-slate-500">{step.description}</span></span><ChevronRight className="size-4 shrink-0 text-slate-500" /></Link></li>)}</ol>
      </section>
      <section className={card} aria-labelledby="channels-heading"><div><h2 id="channels-heading" className="text-lg font-semibold text-white">Interacciones por canal</h2><p className="mt-1 text-sm text-slate-400">Últimos 30 días</p></div>
        <div role="img" aria-label={`${dm} mensajes directos y ${comments} comentarios`} className="flex h-3 overflow-hidden rounded-full bg-white/6">{received > 0 && <><div className="bg-indigo-400" style={{ width: `${dm / received * 100}%` }} /><div className="bg-fuchsia-400" style={{ width: `${comments / received * 100}%` }} /></>}</div>
        <div className="space-y-3"><div className="flex items-center gap-2 text-sm"><MessageCircle className="size-4 text-indigo-400" /><span className="grow text-slate-300">Mensajes directos</span><strong className="tabular-nums text-white">{number.format(dm)}</strong></div><div className="flex items-center gap-2 text-sm"><MessageSquareText className="size-4 text-fuchsia-400" /><span className="grow text-slate-300">Comentarios</span><strong className="tabular-nums text-white">{number.format(comments)}</strong></div></div>
      </section>{!review && <section className={card}><div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-emerald-400/12 text-emerald-300"><MousePointerClick size={21}/></span><div><h2 className="text-lg font-semibold">Rendimiento de enlaces</h2><p className="text-sm text-slate-400">Consultá los enlaces más abiertos y las métricas por flujo.</p></div></div><Link href="/portal/instagram?view=analytics#enlaces" className={secondaryButton}>Ver clics e insights <ArrowRight size={16}/></Link></section>}{review && <section className={card}><h2 className="text-lg font-semibold text-white">Revisión de Meta</h2><p className="text-sm leading-relaxed text-slate-400">Probá la publicación de una foto con tu cuenta de acceso de revisión.</p><Link href={dashboardHref('review')} className={secondaryButton}>Abrir prueba de publicación <ArrowRight className="size-4" /></Link></section>}
    </div>
  </>;
}
