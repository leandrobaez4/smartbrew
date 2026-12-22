import Link from 'next/link';
import { Workflow, Plus, ArrowUpRight, ArrowLeft, Folder, Archive, Camera, LayoutGrid, List, Search, ChevronRight } from 'lucide-react';
import { portalDb } from '@/lib/portal';
import { validateFlowGraph, newFlowGraph } from '@/lib/flow-engine-graph';
import { FlowBuilder } from './flows-builder';
import { flowTemplateGallery } from '@/lib/flow-templates';
import type { Prisma } from '@prisma/client';
import { FlowTemplateGallery } from './flow-template-gallery';
import { QuickFlowWizard } from './quick-flow-wizard';
import { FlowFolderControls, FlowOrganizationControls } from './flow-organization-controls';

export async function FlowPanel({ connectionId, workspaceId, canManage, flowId, duplicateId, query, template, category, advanced, folder, state, trigger, sort, direction, layout, isOwner = true }: { connectionId: string | null; workspaceId: string; canManage: boolean; flowId?: string; duplicateId?: string; query?: string; template?: string; category?: string; advanced?: string; folder?: string; state?: string; trigger?: string; sort?: string; direction?: string; layout?: string; isOwner?: boolean }) {
  if (category !== undefined && canManage && !flowId) return <FlowTemplateGallery category={category} search={query?.trim().slice(0, 120) ?? ''} connected={Boolean(connectionId)}/>;
  if (!connectionId) {
    const preset = canManage && flowId === 'new' ? flowTemplateGallery.find(item => item.id === template) : undefined;
    return <div className="space-y-4">
      {flowId === 'new' && <Link href="/portal/instagram?view=flows&category=all" className="inline-flex items-center gap-2 text-sm font-medium text-[var(--flow-muted)]"><ArrowLeft size={16}/> Volver a plantillas</Link>}
      <section className="rounded-2xl border border-[var(--flow-line)] bg-white px-6 py-10 text-center">
        <span className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-[var(--flow-soft)] text-[var(--flow-primary)]"><Workflow size={28}/></span>
        <h2 className="text-xl font-semibold text-[var(--flow-ink)]">{preset?.title ?? (flowId === 'new' ? 'Diseñá tu propia conversación' : 'Empezá con tu primera automatización')}</h2>
        {preset && <p className="mx-auto mt-2 max-w-lg text-sm text-[var(--flow-muted)]">{preset.description}</p>}
        <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-[var(--flow-muted)]">{isOwner ? 'Vinculá tu cuenta profesional de Instagram para configurar, probar y publicar automatizaciones.' : 'El propietario del espacio debe vincular una cuenta profesional de Instagram para configurar automatizaciones.'}</p>
        {preset && <p className="mx-auto mt-2 max-w-lg text-sm text-[var(--flow-muted)]">{preset.setup}</p>}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {isOwner && <Link className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white" href="/portal/instagram?view=settings"><Camera size={17}/> Conectar Instagram</Link>}
          {canManage && <Link className="inline-flex items-center gap-2 rounded-xl border border-[var(--flow-line)] px-4 py-2.5 text-sm font-semibold text-[var(--flow-primary)]" href="/portal/instagram?view=flows&category=all">{flowId === 'new' ? 'Explorar plantillas' : 'Crear automatización'} <ChevronRight size={17}/></Link>}
        </div>
      </section>
    </div>;
  }
  if (flowId === 'new' && canManage) {
    const preset = !duplicateId ? flowTemplateGallery.find(item => item.id === template) : undefined;
    if (advanced !== '1' && preset?.guided) return <QuickFlowWizard key={preset.id} connectionId={connectionId} workspaceId={workspaceId} template={preset.guided.template} preset={preset.guided.preset} templateId={preset.id}/>;
    const versionId = duplicateId?.startsWith('version-') ? duplicateId.slice(8) : null;
    const version = versionId && versionId.length <= 128 ? await portalDb.flowVersion.findFirst({ where: { id: versionId, automation: { connectionId } }, select: { graph: true, number: true, automation: { select: { title: true } } } }) : null;
    const duplicate = duplicateId && !versionId && duplicateId.length <= 128 ? await portalDb.flowAutomation.findFirst({ where: { id: duplicateId, connectionId, archivedAt: null }, select: { title: true, draft: true } }) : null;
    const graph = version ? validateFlowGraph(version.graph).graph : duplicate && validateFlowGraph(duplicate.draft).graph;
    const copyTitle = version ? `${version.automation.title.slice(0, 104)} (v${version.number})` : duplicate ? `${duplicate.title.slice(0, 110)} (copia)` : null;
    if (duplicateId && (!copyTitle || !graph)) return <section className="rounded-xl border border-slate-700 bg-white p-5"><p className="text-sm text-slate-200">No pudimos recuperar la automatización o versión solicitada.</p><Link href="/portal/instagram?view=flows" className="mt-3 inline-block text-sm text-indigo-300 underline">Volver a automatizaciones</Link></section>;
    const initialGraph = newFlowGraph(trigger === 'live' ? 'LIVE_COMMENT' : trigger === 'comment' ? 'COMMENT' : 'DM');
    if (trigger === 'story') initialGraph.trigger = { ...initialGraph.trigger, storyReply: true, mode: 'any', keyword: '' };
    const initialTitle = trigger === 'live' ? 'Comentarios en vivo' : trigger === 'comment' ? 'Comentarios' : trigger === 'story' ? 'Respuestas a historias' : 'Mensajes privados';
    const blank = ['comment', 'story', 'dm', 'live'].includes(trigger ?? '') ? { id: '', title: initialTitle, draft: initialGraph, enabled: false, updatedAt: '', version: null } : null;
    const draft = copyTitle && graph ? { id: '', title: copyTitle, draft: graph, enabled: false, updatedAt: '', version: null } : preset ? { id: '', title: preset.title, draft: preset.graph, enabled: false, updatedAt: '', version: null } : blank;
    return <div className="space-y-4">{version && <aside className="rounded-xl border border-indigo-400/20 bg-indigo-500/8 p-4 text-sm leading-relaxed text-indigo-100">Copia de la versión {version.number}. Guardala como un nuevo borrador para poder editarla.</aside>}{preset && <aside className="rounded-xl border border-indigo-400/20 bg-indigo-500/8 p-4 text-sm leading-relaxed text-indigo-100"><strong>Configurá tu plantilla. </strong>{preset.setup}</aside>}<FlowBuilder key={duplicateId || preset?.id || trigger || 'new'} flow={draft} connectionId={connectionId} workspaceId={workspaceId} canManage /></div>;
  }
  if (flowId && flowId !== 'new') {
    const flow = await portalDb.flowAutomation.findFirst({ where: { id: flowId, connectionId }, include: { publishedVersion: { select: { number: true } } } });
    if (flow) {
      const [runs, versions] = await Promise.all([
        portalDb.flowRun.findMany({ where: { automationId: flow.id, connectionId }, select: { id: true, status: true, createdAt: true, version: { select: { number: true } }, steps: { select: { status: true, nodeId: true, errorCode: true }, orderBy: { sequence: 'asc' }, take: 20 } }, orderBy: { createdAt: 'desc' }, take: 20 }),
        portalDb.flowVersion.findMany({ where: { automationId: flow.id }, select: { id: true, number: true, createdAt: true, _count: { select: { runs: true } } }, orderBy: { number: 'desc' }, take: 50 }),
      ]);
      return <div className="space-y-5">{canManage && !flow.archivedAt && <div className="flex justify-end"><Link className="text-xs font-semibold text-slate-400 hover:text-indigo-400" href={`/portal/instagram?view=flows&flow=new&duplicate=${flow.id}`}>Duplicar como borrador</Link></div>}{flow.archivedAt && <aside className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">Esta automatización está archivada. Restaurala desde la lista de archivadas para editarla. <Link href="/portal/instagram?view=flows&state=archived" className="underline">Ver archivadas</Link></aside>}<FlowBuilder key={flow.id} flow={{ id: flow.id, title: flow.title, draft: validateFlowGraph(flow.draft).graph ?? newFlowGraph(), enabled: flow.enabled, updatedAt: flow.updatedAt.toISOString(), version: flow.publishedVersion?.number ?? null, nextMediaId: flow.nextMediaId }} connectionId={connectionId} workspaceId={workspaceId} canManage={canManage && !flow.archivedAt}/><details className="space-y-3 rounded-xl border border-slate-700 bg-white p-4"><summary className="cursor-pointer font-semibold text-white">Historial de versiones <span className="text-xs font-normal text-slate-400">({versions.length})</span></summary>{versions.length ? <ul className="space-y-2">{versions.map(version => <li key={version.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 p-3"><div><p className="text-sm font-semibold text-slate-100">Versión {version.number} {version.id === flow.publishedVersionId && <span className="ml-2 rounded-full bg-indigo-950 px-2 py-1 text-xs text-indigo-200">{flow.enabled ? 'Activa' : 'Última publicada'}</span>}</p><p className="mt-1 text-xs text-slate-400">{version.createdAt.toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })} · {version._count.runs} ejecuciones</p></div>{canManage && <Link className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-indigo-200 hover:border-indigo-400" href={`/portal/instagram?view=flows&flow=new&duplicate=version-${version.id}`}>Copiar como borrador</Link>}</li>)}</ul> : <p className="text-sm text-slate-400">Todavía no hay versiones publicadas.</p>}</details><details className="space-y-3 rounded-xl border border-slate-700 bg-white p-4"><summary className="cursor-pointer font-semibold text-white">Ejecuciones recientes <span className="text-xs font-normal text-slate-400">({runs.length})</span></summary>{runs.length ? runs.map(run => <details key={run.id} className="rounded-lg border border-white/10 p-3"><summary className="cursor-pointer text-sm text-slate-200">{run.createdAt.toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })} · Versión {run.version.number} · {run.status}</summary><ul className="mt-3 space-y-1 text-xs text-slate-400">{run.steps.map((step, idx) => <li key={idx}>{step.nodeId} · {step.status}{step.errorCode ? ` · ${step.errorCode}` : ''}</li>)}</ul></details>) : <p className="text-sm text-slate-400">Todavía no hay ejecuciones.</p>}</details></div>;
    }
  }
  const search = query?.trim().slice(0, 120) || '';
  const selectedFolder = folder?.slice(0, 128) || '';
  const selectedState = ['active', 'paused', 'draft', 'archived'].includes(state ?? '') ? state : '';
  const selectedTrigger = ['dm', 'story', 'comment', 'live'].includes(trigger ?? '') ? trigger : '';
  const selectedSort = sort === 'name' || sort === 'runs' ? sort : 'modified';
  const selectedDirection = direction === 'asc' ? 'asc' : 'desc';
  const selectedLayout = layout === 'grid' ? 'grid' : 'list';
  const orderBy: Prisma.FlowAutomationOrderByWithRelationInput = selectedSort === 'name'
    ? { title: selectedDirection } : selectedSort === 'runs' ? { runs: { _count: selectedDirection } } : { updatedAt: selectedDirection };
  function listHref(overrides: Record<string, string> = {}) {
    const params = new URLSearchParams({
      view: 'flows', q: search, folder: selectedFolder, state: selectedState || '', trigger: selectedTrigger || '',
      sort: selectedSort, direction: selectedDirection, layout: selectedLayout, ...overrides,
    });
    for (const [key, value] of [...params.entries()]) if (!value) params.delete(key);
    return `/portal/instagram?${params.toString()}`;
  }
  const folders = await portalDb.flowFolder.findMany({ where: { connectionId }, select: { id: true, name: true }, orderBy: { name: 'asc' } });
  const currentFolder = folders.find(item => item.id === selectedFolder);
  const scope = { connectionId, workspaceId };
  const rows = await portalDb.flowAutomation.findMany({
    where: {
      connectionId,
      archivedAt: selectedState === 'archived' ? { not: null } : null,
      ...(selectedFolder ? { folderId: selectedFolder === 'unfiled' ? null : selectedFolder } : {}),
      ...(selectedState === 'active' ? { enabled: true } : selectedState === 'paused' ? { enabled: false, publishedVersionId: { not: null } } : selectedState === 'draft' ? { publishedVersionId: null } : {}),
      ...(search ? { title: { contains: search, mode: 'insensitive' } } : {}),
    },
    include: { publishedVersion: { select: { number: true, graph: true } }, _count: { select: { runs: true } } },
    orderBy: [orderBy, { id: 'asc' }],
  });
  const flows = rows.flatMap(flow => {
    const graph = validateFlowGraph(flow.publishedVersion?.graph ?? flow.draft).graph;
    const source = graph?.trigger.kind === 'LIVE_COMMENT' ? 'live' : graph?.trigger.kind === 'COMMENT' ? 'comment' : graph?.trigger.storyReply ? 'story' : 'dm';
    return !selectedTrigger || selectedTrigger === source ? [{ flow, source, nextPost: graph?.trigger.nextPost }] : [];
  });
  const input = 'min-w-0 rounded-xl border border-[var(--flow-line)] bg-white px-3 py-2.5 text-sm text-[var(--flow-ink)]';
  const button = 'inline-flex items-center gap-2 rounded-xl border border-[var(--flow-line)] bg-white px-4 py-2.5 text-sm font-medium text-[var(--flow-muted)] hover:bg-[var(--flow-neutral)]';
  const archived = selectedState === 'archived';
  const activeFilters = Boolean(search || selectedFolder || selectedTrigger || (selectedState && !archived));
  const status = (flow: typeof rows[number]) => flow.archivedAt
    ? { text: 'Archivada', style: 'bg-[var(--flow-neutral)] text-[var(--flow-muted)]' }
    : flow.enabled ? { text: 'Activa', style: 'bg-[#e8f6ef] text-[#16734f]' }
      : flow.publishedVersionId ? { text: 'Pausada', style: 'bg-[#fff3dc] text-[#905913]' }
        : { text: 'Borrador', style: 'bg-[var(--flow-neutral)] text-[var(--flow-muted)]' };
  const sourceLabel = (source: string) => source === 'live' ? 'Comentarios en vivo' : source === 'comment' ? 'Comentarios' : source === 'story' ? 'Historias' : 'Mensajes directos';
  const sortOptions = [
    { value: 'modified', label: 'Modificación' },
    { value: 'name', label: 'Nombre' },
    { value: 'runs', label: 'Ejecuciones' },
  ];
  return <div className="space-y-4">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-[var(--flow-ink)]">Tus automatizaciones</h2>
        <p className="mt-1 text-sm text-[var(--flow-muted)]">Administrá tus conversaciones automáticas y revisá su actividad.</p>
      </div>
      {canManage && <Link className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white" href="/portal/instagram?view=flows&category=all"><Plus size={19}/> Crear automatización</Link>}
    </header>
    <section className="space-y-4 rounded-2xl border border-[var(--flow-line)] bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Estado de automatizaciones" className="flex gap-1 rounded-xl bg-[var(--flow-neutral)] p-1">
          <Link aria-current={!archived ? 'page' : undefined} className={`rounded-lg px-3 py-2 text-sm font-medium ${!archived ? 'bg-white text-[var(--flow-primary)] shadow-sm' : 'text-[var(--flow-muted)]'}`} href={listHref({ state: '' })}>Mis flujos</Link>
          <Link aria-current={archived ? 'page' : undefined} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium ${archived ? 'bg-white text-[var(--flow-primary)] shadow-sm' : 'text-[var(--flow-muted)]'}`} href={listHref({ state: 'archived' })}><Archive size={15}/> Archivadas</Link>
        </nav>
        <div className="flex items-start gap-2">
          {canManage && !archived && <FlowFolderControls scope={scope}/>}
          <nav aria-label="Vista de automatizaciones" className="flex rounded-lg border border-[var(--flow-line)] p-0.5">
            <Link aria-label="Vista de lista" title="Vista de lista" aria-current={selectedLayout === 'list' ? 'page' : undefined} href={listHref({ layout: 'list' })} className={`rounded-md p-2 ${selectedLayout === 'list' ? 'bg-[var(--flow-soft)] text-[var(--flow-primary)]' : 'text-[var(--flow-muted)]'}`}><List size={17}/></Link>
            <Link aria-label="Vista de tarjetas" title="Vista de tarjetas" aria-current={selectedLayout === 'grid' ? 'page' : undefined} href={listHref({ layout: 'grid' })} className={`rounded-md p-2 ${selectedLayout === 'grid' ? 'bg-[var(--flow-soft)] text-[var(--flow-primary)]' : 'text-[var(--flow-muted)]'}`}><LayoutGrid size={17}/></Link>
          </nav>
        </div>
      </div>
      <form className="flex flex-wrap items-center gap-2" method="get" action="/portal/instagram">
        <input type="hidden" name="view" value="flows"/>
        <input type="hidden" name="layout" value={selectedLayout}/>
        {archived && <input type="hidden" name="state" value="archived"/>}
        <label className="relative min-w-48 grow basis-64">
          <Search className="pointer-events-none absolute left-3 top-3 size-4 text-[var(--flow-muted)]"/>
          <input name="q" defaultValue={search} aria-label="Buscar automatización" placeholder="Buscar por nombre" maxLength={120} className={`${input} w-full pl-9`}/>
        </label>
        <select name="folder" aria-label="Filtrar por carpeta" defaultValue={selectedFolder} className={input}><option value="">Todas las carpetas</option><option value="unfiled">Sin carpeta</option>{folders.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
        {!archived && <select name="state" aria-label="Filtrar por estado" defaultValue={selectedState} className={input}><option value="">Todos los estados</option><option value="active">Activas</option><option value="paused">Pausadas</option><option value="draft">Borradores</option></select>}
        <select name="trigger" aria-label="Filtrar por interacción" defaultValue={selectedTrigger} className={input}><option value="">Todas las interacciones</option><option value="dm">Mensajes directos</option><option value="story">Historias</option><option value="comment">Comentarios</option><option value="live">Comentarios en vivo</option></select>
        <div className="flex flex-wrap items-center gap-1.5">
          <select name="sort" aria-label="Ordenar automatizaciones por" defaultValue={selectedSort} className={input}>{sortOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
          <select name="direction" aria-label="Dirección del orden" defaultValue={selectedDirection} className={input}><option value="desc">Descendente</option><option value="asc">Ascendente</option></select>
        </div>
        <button type="submit" className={button}>Aplicar</button>
        {activeFilters && <Link className="px-2 py-2 text-sm text-[var(--flow-primary)]" href={listHref({ q: '', folder: '', state: archived ? 'archived' : '', trigger: '' })}>Limpiar</Link>}
      </form>
      {currentFolder && canManage && !archived && <FlowFolderControls key={currentFolder.id} scope={scope} folder={currentFolder}/>}
    </section>
    {flows.length ? <section className={selectedLayout === 'list' ? 'overflow-hidden rounded-2xl border border-[var(--flow-line)] bg-white divide-y divide-[var(--flow-line)]' : 'grid gap-4 md:grid-cols-2 xl:grid-cols-3'}>
      {selectedLayout === 'list' && <div className="hidden grid-cols-[minmax(0,2.3fr)_minmax(0,1fr)_minmax(0,1.2fr)_85px_110px] gap-3 bg-[var(--flow-neutral)] px-5 py-3 text-xs font-semibold text-[var(--flow-muted)] lg:grid">
        <Link href={listHref({ sort: 'name', direction: selectedSort === 'name' && selectedDirection === 'asc' ? 'desc' : 'asc' })}>Nombre {selectedSort === 'name' && (selectedDirection === 'asc' ? '↑' : '↓')}</Link>
        <span>Estado</span><span>Interacción</span>
        <Link href={listHref({ sort: 'runs', direction: selectedSort === 'runs' && selectedDirection === 'desc' ? 'asc' : 'desc' })}>Ejecuciones {selectedSort === 'runs' && (selectedDirection === 'asc' ? '↑' : '↓')}</Link>
        <Link href={listHref({ sort: 'modified', direction: selectedSort === 'modified' && selectedDirection === 'desc' ? 'asc' : 'desc' })}>Modificado {selectedSort === 'modified' && (selectedDirection === 'asc' ? '↑' : '↓')}</Link>
      </div>}
      {flows.map(({ flow, source, nextPost }) => {
        const flowStatus = status(flow);
        const folderName = folders.find(item => item.id === flow.folderId)?.name ?? 'Sin carpeta';
        const updated = flow.updatedAt.toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' });
        return <article key={flow.id} className={selectedLayout === 'grid' ? 'space-y-3 rounded-2xl border border-[var(--flow-line)] bg-white p-5 hover:border-[var(--flow-primary)]' : 'px-4 py-3 sm:px-5'}>
          <Link href={`/portal/instagram?view=flows&flow=${flow.id}`} className={selectedLayout === 'list' ? 'grid items-center gap-2 py-2 lg:grid-cols-[minmax(0,2.3fr)_minmax(0,1fr)_minmax(0,1.2fr)_85px_110px] lg:gap-3' : 'block space-y-3'}>
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--flow-soft)] text-[var(--flow-primary)]"><Workflow size={21}/></span>
              <div className="min-w-0 flex-1">
                <h3 className="break-words text-sm font-semibold text-[var(--flow-ink)]">{flow.title}</h3>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--flow-muted)]"><Folder size={12}/> {folderName}</p>
              </div>
              {selectedLayout === 'grid' && <ArrowUpRight size={17} className="text-[var(--flow-muted)]"/>}
            </div>
            <span className={`w-fit rounded-full px-2.5 py-1 text-xs font-medium ${flowStatus.style}`}>{flowStatus.text}</span>
            <span className="text-xs text-[var(--flow-muted)]">{sourceLabel(source)}</span>
            <span className="text-xs text-[var(--flow-muted)]">{flow._count.runs} <span className={selectedLayout === 'list' ? 'lg:hidden' : ''}>ejecuciones</span></span>
            <span className="text-xs text-[var(--flow-muted)]"><span className={selectedLayout === 'list' ? 'lg:hidden' : ''}>Actualizado </span>{updated}</span>
          </Link>
          {nextPost && <p className="mb-2 text-xs text-[var(--flow-primary)]">{flow.nextMediaId ? 'Próxima publicación vinculada' : 'Esperando próxima publicación'}</p>}
          {canManage && <FlowOrganizationControls scope={scope} flow={{ id: flow.id, updatedAt: flow.updatedAt.toISOString(), folderId: flow.folderId, archived: Boolean(flow.archivedAt) }} folders={folders}/>}
        </article>;
      })}
    </section> : <div className="rounded-2xl border border-dashed border-[var(--flow-line)] bg-white p-10 text-center">
      <Workflow size={32} className="mx-auto mb-4 text-[var(--flow-primary)]"/>
      <h3 className="font-semibold text-[var(--flow-ink)]">{activeFilters ? 'Sin resultados' : archived ? 'No hay flujos archivados' : 'Tu primer flujo'}</h3>
      <p className="mt-2 text-sm text-[var(--flow-muted)]">{activeFilters ? 'Probá con otros filtros.' : archived ? 'Las automatizaciones que archives aparecerán acá.' : 'Elegí una plantilla para configurar tu primera respuesta automática.'}</p>
      {canManage && !archived && !activeFilters && <Link href="/portal/instagram?view=flows&category=all" className="mt-5 inline-flex items-center gap-2 rounded-xl border border-[var(--flow-accent-line)] bg-[var(--flow-soft)] px-4 py-2.5 text-sm font-semibold text-[var(--flow-primary)]">Elegir una plantilla <ChevronRight size={17}/></Link>}
    </div>}
    {canManage && !archived && <p className="rounded-xl border border-[var(--flow-line)] bg-white px-4 py-3 text-sm text-[var(--flow-muted)]">Las reglas existentes siguen teniendo prioridad en nuevos mensajes. Para que los flujos respondan, activá la automatización general de Instagram{isOwner && <> en <Link className="font-medium text-[var(--flow-primary)] underline" href="/portal/instagram?view=automations">Reglas rápidas</Link></>}.</p>}
  </div>;
}
