import Link from 'next/link';
import {
  ArrowLeft, ArrowRight, Bot, Camera, ChevronRight, FilePlus2, Link2,
  MessageCircle, MessageSquareText, Radio, Search, Sparkles, UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { FlowFollowersCard } from './flow-followers-card';
import { flowTemplateGallery, type FlowTemplate } from '@/lib/flow-templates';

const featuredIds = ['comment-links', 'story-links', 'default-dm'];
const filters = [
  { id: 'all', label: 'Todas' },
  { id: 'goal-audience', label: 'Ampliar audiencia' },
  { id: 'goal-engagement', label: 'Generar conversaciones' },
  { id: 'goal-traffic', label: 'Compartir enlaces' },
  { id: 'goal-sales', label: 'Conseguir clientes' },
  { id: 'source-comment', label: 'Publicaciones y reels' },
  { id: 'source-dm', label: 'Mensajes privados' },
  { id: 'source-story', label: 'Historias' },
  { id: 'source-live', label: 'Comentarios en vivo' },
  { id: 'source-follow', label: 'Nuevos seguidores' },
  { id: 'guided', label: 'Con asistente' },
  { id: 'advanced', label: 'Con editor visual' },
  { id: 'sequences', label: 'Varios pasos' },
  { id: 'ai', label: 'Inteligencia artificial' },
] as const;
type Filter = typeof filters[number]['id'];
const legacyFilters: Record<string, Filter> = {
  comments: 'source-comment', stories: 'source-story', messages: 'source-dm',
  sales: 'goal-sales', live: 'source-live', 'mode-guided': 'guided', 'mode-advanced': 'advanced',
};

const sourceStyles: Record<FlowTemplate['source'], { Icon: LucideIcon; style: string; label: string }> = {
  comment: { Icon: MessageCircle, style: 'bg-[var(--flow-soft)] text-[var(--flow-primary)]', label: 'Comentarios' },
  dm: { Icon: MessageSquareText, style: 'bg-[var(--flow-cream)] text-[var(--flow-ink)]', label: 'Mensajes directos' },
  live: { Icon: Radio, style: 'bg-[var(--flow-copper-soft)] text-[var(--flow-copper-ink)]', label: 'En vivo' },
  story: { Icon: Camera, style: 'bg-[var(--flow-copper-soft)] text-[var(--flow-copper-ink)]', label: 'Historias' },
};

const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const galleryUrl = (category: string, search: string) => {
  const params = new URLSearchParams({ view: 'flows', category });
  if (search) params.set('q', search);
  return `/portal/instagram?${params.toString()}#plantillas`;
};

function matchesFilter(template: FlowTemplate, filter: Filter) {
  if (filter === 'all') return true;
  if (filter === 'ai') return template.category === 'ai';
  if (filter === 'sequences') return template.graph.nodes.length > 1;
  if (filter.startsWith('goal-')) return template.goals.some(goal => filter === `goal-${goal}`);
  if (filter.startsWith('source-')) return filter === `source-${template.source}`;
  return filter === template.mode;
}

export function flowTemplateHref(template: FlowTemplate) {
  return `/portal/instagram?view=flows&flow=new&template=${encodeURIComponent(template.id)}`;
}

function TemplatePreview({ template }: { template: FlowTemplate }) {
  const source = sourceStyles[template.source];
  const First = source.Icon;
  const Last = template.category === 'ai' ? Bot : template.goals.includes('traffic') ? Link2 : template.goals.includes('sales') ? UsersRound : MessageSquareText;
  return (
    <div aria-hidden="true" className={`flex min-h-20 items-center justify-center gap-2 rounded-xl ${source.style}`}>
      <span className="grid size-10 place-items-center rounded-xl bg-white shadow-sm"><First size={20}/></span>
      <span className="w-5 border-t border-dashed border-current opacity-35"/>
      <span className="grid size-9 place-items-center rounded-xl bg-white shadow-sm"><Sparkles size={19}/></span>
      <span className="w-5 border-t border-dashed border-current opacity-35"/>
      <span className="grid size-10 place-items-center rounded-xl bg-white shadow-sm"><Last size={20}/></span>
    </div>
  );
}

function TemplateCard({ template, connected, featured = false }: { template: FlowTemplate; connected: boolean; featured?: boolean }) {
  const source = sourceStyles[template.source];
  const guided = template.mode === 'guided';
  return (
    <article className="group flex min-w-0 flex-col rounded-2xl border border-[var(--flow-line)] bg-white p-4 transition-shadow hover:border-[var(--flow-primary)] hover:shadow-sm">
      {featured ? <TemplatePreview template={template}/> : <span className={`grid size-10 place-items-center rounded-xl ${source.style}`}><source.Icon size={20}/></span>}
      <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-medium text-[var(--flow-muted)]">
        <span>{source.label}</span><span aria-hidden="true">·</span>
        <span className="text-[var(--flow-primary)]">{guided ? 'Configuración guiada' : 'Editor visual'}</span>
      </div>
      <h3 className="mt-2 text-[15px] font-semibold leading-snug text-[var(--flow-ink)]">{template.title}</h3>
      <p className="mt-2 flex-1 text-sm leading-relaxed text-[var(--flow-muted)]">{template.description}</p>
      <Link className="mt-4 flex min-h-10 items-center justify-between gap-2 rounded-lg border border-[var(--flow-line)] px-3 py-2 text-sm font-semibold text-[var(--flow-primary)] group-hover:border-[var(--flow-accent-line)] group-hover:bg-[var(--flow-soft)]" href={flowTemplateHref(template)}>
        {connected ? 'Configurar' : 'Ver plantilla'} <ChevronRight size={17}/>
      </Link>
    </article>
  );
}

function FilterGroup({ ids, label, selected, search }: { ids: readonly Filter[]; label: string; selected: Filter; search: string }) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-[var(--flow-muted)]">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {filters.filter(item => ids.includes(item.id)).map(item => (
          <Link key={item.id} href={galleryUrl(item.id, search)} aria-current={selected === item.id ? 'page' : undefined}
            className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${selected === item.id ? 'border-[var(--flow-accent-line)] bg-[var(--flow-soft)] text-[var(--flow-primary)]' : 'border-[var(--flow-line)] bg-white text-[var(--flow-muted)] hover:bg-[var(--flow-neutral)]'}`}>
            {item.label}
          </Link>
        ))}
      </div>
    </div>
  );
}

function BlankFlowChooser() {
  return <section className="space-y-5">
    <Link href="/portal/instagram?view=flows&category=all" className="inline-flex items-center gap-2 text-sm font-medium text-[var(--flow-muted)]"><ArrowLeft size={16}/> Volver a plantillas</Link>
    <div><h2 className="text-2xl font-semibold tracking-tight text-[var(--flow-ink)]">Elegí cómo empezará tu flujo</h2><p className="mt-1.5 text-sm text-[var(--flow-muted)]">Seleccioná la interacción que iniciará tu automatización y definí los pasos en el editor visual.</p></div>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {([
        ['comment', 'Comentario en una publicación o reel', 'Envía una respuesta privada a quien comenta.'],
        ['dm', 'Mensaje privado', 'Inicia una conversación por Instagram Direct.'],
        ['story', 'Respuesta a una historia', 'Entabla una conversación al recibir una respuesta o reacción.'],
        ['live', 'Comentario durante un vivo', 'Envía un único mensaje privado mientras transmitís.'],
      ] as const).map(([source, title, description]) => {
        const { Icon, style } = sourceStyles[source];
        return <article key={source} className="flex min-w-0 flex-col rounded-2xl border border-[var(--flow-line)] bg-white p-5">
          <span className={`grid size-12 place-items-center rounded-xl ${style}`}><Icon size={23}/></span>
          <h3 className="mt-4 font-semibold text-[var(--flow-ink)]">{title}</h3><p className="mt-2 flex-1 text-sm text-[var(--flow-muted)]">{description}</p>
          <Link className="mt-5 inline-flex items-center justify-between gap-2 rounded-xl border border-[var(--flow-accent-line)] px-3 py-2.5 text-sm font-medium text-[var(--flow-primary)] hover:bg-[var(--flow-soft)]" href={`/portal/instagram?view=flows&flow=new&trigger=${source}`}>Elegir <ChevronRight size={16}/></Link>
        </article>;
      })}
    </div>
  </section>;
}

export function FlowTemplateGallery({ category: requested, search, connected }: { category?: string; search: string; connected: boolean }) {
  if (requested === 'blank') return <BlankFlowChooser/>;
  const legacy = requested && Object.hasOwn(legacyFilters, requested) ? legacyFilters[requested] : undefined;
  const filter = filters.find(item => item.id === requested)?.id ?? legacy ?? 'all';
  const text = normalize(search);
  const candidates = flowTemplateGallery.filter(item => matchesFilter(item, filter) && (!text || normalize(`${item.title} ${item.description} ${sourceStyles[item.source].label}`).includes(text)));
  const showFollowerBeta = ['all', 'goal-audience', 'source-follow'].includes(filter) &&
    (!text || normalize('Dar la bienvenida a nuevos seguidores, saludo al seguir la cuenta Instagram Meta').includes(text));
  const isDefault = filter === 'all' && !search;
  const featured = isDefault ? featuredIds.flatMap(id => candidates.filter(item => item.id === id)) : [];
  const remaining = candidates.filter(item => !featured.some(feature => feature.id === item.id));
  return (
    <section id="plantillas" className="scroll-mt-3 space-y-6">
      <Link href="/portal/instagram?view=flows" className="inline-flex items-center gap-2 text-sm font-medium text-[var(--flow-muted)] hover:text-[var(--flow-primary)]"><ArrowLeft size={16}/> Mis automatizaciones</Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-[var(--flow-ink)]">¿Qué querés automatizar?</h2>
          <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-[var(--flow-muted)]">Elegí una idea preparada o armá una conversación a medida.</p>
        </div>
        <Link href="/portal/instagram?view=flows&category=blank" className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white"><FilePlus2 size={18}/> Crear desde cero</Link>
      </header>
      {!connected && <p className="rounded-xl border border-[var(--flow-accent-line)] bg-[var(--flow-soft)] px-4 py-3 text-sm leading-relaxed text-[var(--flow-primary)]">Podés recorrer todas las plantillas. Para configurar y ejecutar tus automatizaciones, primero vinculá la cuenta de Instagram del espacio.</p>}
      <div className="space-y-4 rounded-2xl border border-[var(--flow-line)] bg-white p-4 sm:p-5">
        <form action="/portal/instagram#plantillas" method="get" className="flex flex-wrap gap-2">
          <input type="hidden" name="view" value="flows"/>
          <input type="hidden" name="category" value={filter}/>
          <label className="relative min-w-44 flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-3 size-4 text-[var(--flow-muted)]"/>
            <input name="q" defaultValue={search} aria-label="Buscar plantilla" placeholder="Buscá una idea para tu negocio" maxLength={120} className="w-full rounded-xl border border-[var(--flow-line)] bg-white py-2.5 pl-10 pr-3 text-sm text-[var(--flow-ink)]"/>
          </label>
          <button className="rounded-xl border border-[var(--flow-line)] px-4 py-2 text-sm font-medium text-[var(--flow-primary)]">Buscar</button>
          {(filter !== 'all' || search) && <Link href={galleryUrl('all', '')} className="inline-flex items-center rounded-xl px-3 text-sm font-medium text-[var(--flow-muted)]">Limpiar</Link>}
        </form>
        <nav aria-label="Filtros de plantillas" className="grid gap-4 border-t border-[var(--flow-line)] pt-4 lg:grid-cols-2">
          <FilterGroup ids={['all', 'goal-audience', 'goal-engagement', 'goal-traffic', 'goal-sales']} label="Por objetivo" selected={filter} search={search}/>
          <FilterGroup ids={['source-comment', 'source-dm', 'source-story', 'source-live', 'source-follow']} label="Por tipo de interacción" selected={filter} search={search}/>
          <div className="lg:col-span-2">
            <FilterGroup ids={['guided', 'advanced', 'sequences', 'ai']} label="Por forma de creación" selected={filter} search={search}/>
          </div>
        </nav>
      </div>
      {featured.length > 0 && <div className="space-y-3">
        <h3 className="text-lg font-semibold text-[var(--flow-ink)]">Para empezar</h3>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{featured.map(template => <TemplateCard key={template.id} template={template} connected={connected} featured/>)}</div>
      </div>}
      {(remaining.length > 0 || showFollowerBeta) && <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-semibold text-[var(--flow-ink)]">{featured.length ? 'Más ideas para tu negocio' : 'Plantillas disponibles'}</h3>
          {!isDefault && <span className="text-xs text-[var(--flow-muted)]">{candidates.length + Number(showFollowerBeta)} {candidates.length + Number(showFollowerBeta) === 1 ? 'resultado' : 'resultados'}</span>}
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{remaining.map(template => <TemplateCard key={template.id} template={template} connected={connected}/>)}{showFollowerBeta && <FlowFollowersCard/>}</div>
      </div>}
      {!candidates.length && !showFollowerBeta && <div className="rounded-2xl border border-dashed border-[var(--flow-line)] bg-white px-6 py-10 text-center">
        <Search className="mx-auto mb-3 text-[var(--flow-muted)]" size={24}/>
        <h3 className="font-semibold text-[var(--flow-ink)]">No encontramos una coincidencia</h3>
        <p className="mt-1 text-sm text-[var(--flow-muted)]">Probá con otro término o explorá todas las plantillas.</p>
        <Link href={galleryUrl('all', '')} className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[var(--flow-line)] px-4 py-2 text-sm font-medium text-[var(--flow-primary)]">Ver todas <ArrowRight size={16}/></Link>
      </div>}
      {connected && <Link href="/portal/instagram?view=knowledge#crear-con-ia" className="inline-flex items-center gap-2 rounded-xl border border-[var(--flow-line)] bg-white px-4 py-2.5 text-sm font-medium text-[var(--flow-primary)]"><Sparkles size={17}/> Diseñar una automatización con IA</Link>}
    </section>
  );
}
