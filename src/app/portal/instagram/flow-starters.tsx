import Link from 'next/link';
import { ArrowRight, BrainCircuit, Clock, GitBranch, MessageCircle, MessagesSquare, Plus, Radio, Send, UserRound } from 'lucide-react';
import { portalDb } from '@/lib/portal';
import { FlowFollowersCard } from './flow-followers-card';
import { validateFlowGraph } from '@/lib/flow-engine-graph';

const root = '/portal/instagram?view=flows';
const templateHref = (id: string) => `${root}&flow=new&template=${id}`;
const panel = 'rounded-2xl border border-[var(--flow-line)] bg-white';
const cta = 'inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--flow-primary)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--flow-primary-hover)]';
const cards = [
  { id: 'default-dm', name: 'Saludo para consultas nuevas', description: 'Prepará una respuesta general para cuando ninguna otra automatización coincida.', icon: MessagesSquare, tone: 'bg-[var(--flow-soft)] text-[var(--flow-primary)]' },
  { id: 'story-links', name: 'Atención desde historias', description: 'Respondé a quienes escriben o reaccionan a tus historias con información de tu negocio.', icon: MessageCircle, tone: 'bg-[var(--flow-copper-soft)] text-[var(--flow-copper-ink)]' },
  { id: 'ai-faq', name: 'Respuestas a preguntas frecuentes', description: 'Usá el conocimiento de tu negocio para atender consultas con inteligencia artificial.', icon: BrainCircuit, tone: 'bg-[var(--flow-cream)] text-[var(--flow-ink)]' },
  { id: 'live-reply', name: 'Responder durante un vivo', description: 'Compartí información por privado a las personas que comentan mientras transmitís.', icon: Radio, tone: 'bg-[var(--flow-copper-soft)] text-[var(--flow-copper-ink)]' },
  { id: 'handoff', name: 'Asistencia de tu equipo', description: 'Detectá solicitudes de atención personal y pasalas a tu bandeja de entrada.', icon: UserRound, tone: 'bg-[var(--flow-soft)] text-[var(--flow-primary)]' },
];

export function FlowSectionNav({ section }: { section?: string }) {
  const current = section === 'basics' || section === 'sequences' ? section : 'library';
  return <nav aria-label="Secciones de automatización" className="flex flex-wrap items-center gap-2 border-b border-[var(--flow-line)]">
    {[{ id: 'library', label: 'Mis automatizaciones' }, { id: 'basics', label: 'Respuestas esenciales' }, { id: 'sequences', label: 'Secuencias' }].map(tab => <Link key={tab.id} href={tab.id === 'library' ? root : `${root}&section=${tab.id}`} aria-current={current === tab.id ? 'page' : undefined} className={`-mb-px inline-flex min-h-11 items-center border-b-2 px-3 text-sm font-medium ${current === tab.id ? 'border-[var(--flow-primary)] text-[var(--flow-primary)]' : 'border-transparent text-[var(--flow-muted)] hover:text-[var(--flow-ink)]'}`}>{tab.label}</Link>)}
  </nav>;
}

export async function FlowStarters({ connectionId }: { connectionId: string | null }) {
  const rows = connectionId ? await portalDb.flowAutomation.findMany({
    where: { connectionId, archivedAt: null },
    select: { id: true, title: true, enabled: true, draft: true, publishedVersion: { select: { graph: true } } },
    orderBy: { updatedAt: 'desc' },
  }) : [];
  const fallback = rows.find(row => {
    const graph = validateFlowGraph(row.publishedVersion?.graph ?? row.draft).graph;
    return graph?.trigger.kind === 'DM' && graph.trigger.mode === 'any' && !graph.trigger.storyReply;
  });
  return <section className="space-y-4">
    <div><h2 className="text-xl font-semibold">Prepará tus respuestas habituales</h2><p className="mt-1 text-sm text-[var(--flow-muted)]">Resolvé las situaciones más frecuentes con pocos pasos.</p></div>
    <div className="grid gap-3 lg:grid-cols-2">{cards.map(({ id, name, description, icon: Icon, tone }) => {
      const installed = id === 'default-dm' ? fallback : undefined;
      return <article key={id} className={`${panel} flex min-w-0 flex-col gap-3 p-5`}>
        <div className="flex items-center justify-between gap-2"><span className={`grid size-11 place-items-center rounded-xl ${tone}`}><Icon size={21}/></span>{installed && <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${installed.enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-[var(--flow-neutral)] text-[var(--flow-muted)]'}`}>{installed.enabled ? 'Publicada' : installed.publishedVersion ? 'Pausada' : 'Borrador'}</span>}</div>
        <h3 className="font-semibold">{name}</h3><p className="grow text-sm leading-relaxed text-[var(--flow-muted)]">{description}</p>
        <Link href={installed ? `${root}&flow=${installed.id}` : templateHref(id)} className="inline-flex items-center gap-2 self-start rounded-lg text-sm font-semibold text-[var(--flow-primary)] hover:underline">{installed ? 'Revisar respuesta' : 'Configurar respuesta'} <ArrowRight size={15}/></Link>
      </article>;
    })}<FlowFollowersCard/></div>
  </section>;
}

export async function FlowSequences({ connectionId }: { connectionId: string | null }) {
  const rows = connectionId ? await portalDb.flowAutomation.findMany({
    where: { connectionId, archivedAt: null },
    select: { id: true, title: true, enabled: true, draft: true, publishedVersion: { select: { graph: true } }, _count: { select: { runs: true } } },
    orderBy: { updatedAt: 'desc' },
  }) : [];
  const sequences = rows.flatMap(row => {
    const graph = validateFlowGraph(row.publishedVersion?.graph ?? row.draft).graph;
    return graph && graph.nodes.length > 1 ? [{ row, graph }] : [];
  });
  const waiting = connectionId && sequences.length ? await portalDb.flowRun.groupBy({
    by: ['automationId'], where: { connectionId, automationId: { in: sequences.map(({ row }) => row.id) }, status: { in: ['WAITING', 'DELAYED'] } }, _count: { _all: true },
  }) : [];
  const pendingCounts = new Map(waiting.map(item => [item.automationId, item._count._all]));
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold">Conversaciones de varios pasos</h2><p className="mt-1 max-w-2xl text-sm text-[var(--flow-muted)]">Agregá preguntas, esperas y recordatorios dentro de la conversación iniciada en Instagram.</p></div><Link href={`${root}&category=sequences`} className={cta}><Plus size={17}/> Crear secuencia</Link></div>
    {sequences.length ? <div className={`${panel} divide-y divide-[var(--flow-line)]`}>{sequences.map(({ row, graph }) => <article key={row.id} className="flex flex-wrap items-center gap-3 p-4 sm:p-5"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--flow-soft)] text-[var(--flow-primary)]"><GitBranch size={20}/></span><div className="min-w-0 flex-1"><Link href={`${root}&flow=${row.id}`} className="block truncate font-semibold hover:underline" title={row.title}>{row.title}</Link><p className="mt-1 text-xs text-[var(--flow-muted)]">{graph.nodes.length} pasos · {row.enabled ? 'Publicada' : row.publishedVersion ? 'Pausada' : 'Borrador'}</p></div><div className="flex items-center gap-4 text-xs text-[var(--flow-muted)]"><span className="inline-flex items-center gap-1.5"><Send size={15}/>{row._count.runs} ejecuciones</span><span className="inline-flex items-center gap-1.5"><Clock size={15}/>{pendingCounts.get(row.id) ?? 0} en espera</span></div><Link href={`${root}&flow=${row.id}`} aria-label={`Abrir ${row.title}`} className="grid size-9 place-items-center rounded-lg text-[var(--flow-primary)] hover:bg-[var(--flow-soft)]"><ArrowRight size={18}/></Link></article>)}</div> : <div className={`${panel} grid justify-items-center gap-3 px-6 py-14 text-center`}><span className="grid size-14 place-items-center rounded-2xl bg-[var(--flow-soft)] text-[var(--flow-primary)]"><GitBranch size={27}/></span><h3 className="font-semibold">Todavía no creaste una secuencia</h3><p className="max-w-md text-sm leading-relaxed text-[var(--flow-muted)]">Empezá con un modelo para calificar una consulta, pedir datos o continuar con un recordatorio.</p><Link href={`${root}&flow=new&template=dm-follow-up`} className="text-sm font-semibold text-[var(--flow-primary)] hover:underline">Preparar un seguimiento <ArrowRight size={15} className="inline"/></Link></div>}
  </section>;
}
