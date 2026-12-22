import { Plus, Settings2 } from 'lucide-react';
import { portalDb } from '@/lib/portal';
import { segmentConditionsSchema, segmentDescription, segmentWhere } from '@/lib/flow-contact-segments';
import type { CrmScope } from '@/lib/flow-crm-tools';
import { CrmSelect, SegmentEditor } from './crm-tools-forms';

export async function loadSegments(connectionId: string, authorizationAt: Date) {
  return portalDb.flowContactSegment.findMany({ where: { connectionId, authorizationAt }, select: { id: true, name: true, conditions: true, updatedAt: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }], take: 30 });
}
export type SavedSegment = Awaited<ReturnType<typeof loadSegments>>[number];
export function selectedSegmentFilter(segments: SavedSegment[], selected?: string) {
  const segment = typeof selected === 'string' ? segments.find(item => item.id === selected) : undefined;
  return { selected: segment, where: segment ? segmentWhere(segment.conditions) ?? { id: { in: [] } } : {} };
}
function href(view: 'contacts' | 'inbox', segment?: string, query?: string, filter?: string) {
  const params = new URLSearchParams({ view });
  if (segment) params.set('segment', segment);
  if (query) params.set('q', query);
  if (filter) params.set('filter', filter);
  return `/portal/instagram?${params.toString()}`;
}
export function SegmentPicker({ segments, active, view, query, filter }: { segments: SavedSegment[]; active?: string; view: 'contacts' | 'inbox'; query?: string; filter?: string }) {
  return <CrmSelect label="Segmentos guardados" value={active ?? ''} options={[{ value: '', label: 'Todos los segmentos', href: href(view, undefined, query, filter) }, ...segments.map(segment => ({ value: segment.id, label: segment.name, href: href(view, segment.id, query, filter) }))]}/>;
}
export function ContactSegmentTools({ segments, active, scope, canManage, query }: { segments: SavedSegment[]; active?: SavedSegment; scope: CrmScope; canManage: boolean; query: string }) {
  const current = active && segmentConditionsSchema.safeParse(active.conditions);
  return <div className="space-y-2"><div className="flex flex-wrap items-start gap-2"><SegmentPicker segments={segments} active={active?.id} view="contacts" query={query}/>{canManage && <details className="min-w-0"><summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-lg border border-white/12 px-3 py-2 text-sm font-medium text-indigo-300"><Plus className="size-4"/>Segmento</summary><div className="mt-2 max-w-xl"><SegmentEditor scope={scope}/></div></details>}{canManage && active && current?.success && <details className="min-w-0"><summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-lg border border-white/12 px-3 py-2 text-sm text-slate-300"><Settings2 className="size-4"/>Editar segmento</summary><div className="mt-2 max-w-xl"><SegmentEditor key={`${active.id}:${active.updatedAt.toISOString()}`} scope={scope} segment={{ id: active.id, name: active.name, conditions: current.data }}/></div></details>}</div>{active && <p className="break-words text-xs text-slate-400">{segmentDescription(active.conditions)}</p>}</div>;
}
