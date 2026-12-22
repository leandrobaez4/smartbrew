import Link from 'next/link';
import type { Prisma, FlowContact } from '@prisma/client';
import { Search, UsersRound, ChevronLeft, ChevronRight, MessageSquareText, UserRound, Download, X } from 'lucide-react';
import { portalDb } from '@/lib/portal';
import { requireFlowWorkspace, type FlowWorkspaceContext } from '@/lib/flow-workspace';
import { ContactEditor, ContactAssignee, ContactCustomFields } from './inbox-forms';
import { contactSegment, visibleContactFields } from './contact-fields';
import { ContactSegmentTools, loadSegments, selectedSegmentFilter } from './contact-segments';
import { ContactTable } from './contact-table';

export type ContactPanelProps = { connectionId: string | null; contactId?: string; page?: string; query?: string; filter?: string; threadPage?: string; segment?: string };
export const pageSize = 20;
export const pageNumber = (value?: string) => typeof value === 'string' && /^\d{1,5}$/.test(value) ? Math.max(1, Math.min(10000, Number(value))) : 1;
export const contactQuery = (value?: string) => typeof value === 'string' ? value.trim().slice(0, 100) : '';
const panel = 'rounded-2xl border border-white/8 bg-[#171925]';
export const smallButton = 'inline-flex items-center justify-center rounded-lg border border-white/12 bg-white/3 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/8';

export function contactUrl(view: 'contacts' | 'inbox', params: Record<string, string | number | undefined> = {}) {
  const query = new URLSearchParams({ view });
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') query.set(key, String(value));
  return `/portal/instagram?${query.toString()}`;
}

export function contactName(contact: Pick<FlowContact, 'displayName' | 'instagramScopedId'>) {
  return contact.displayName || `Instagram · ${contact.instagramScopedId.slice(-6)}`;
}

export function contactSearchWhere(query: string): Prisma.FlowContactWhereInput {
  if (!query) return {};
  const segment = contactSegment(query);
  if (query.startsWith('tag:') || query.startsWith('campo:')) return segment ?? { id: { in: [] } };
  return { OR: [{ displayName: { contains: query, mode: 'insensitive' } }, { instagramScopedId: { contains: query } }, { tags: { has: query } }] };
}

export async function contactConnection(connectionId: string | null, context: FlowWorkspaceContext) {
  if (!connectionId) return null;
  return portalDb.instagramConnection.findFirst({ where: { id: connectionId, memberId: context.ownerId }, select: { id: true, authorizedAt: true, expiresAt: true, username: true, webhookSubscribed: true, grantedScopes: true, loginType: true } });
}

export function ContactEmpty({ view }: { view: 'contacts' | 'inbox' }) {
  return <section className={`${panel} grid justify-items-center gap-3 px-6 py-12 text-center`}><span className="grid size-14 place-items-center rounded-2xl bg-indigo-500/12 text-indigo-300">{view === 'contacts' ? <UsersRound className="size-7" /> : <MessageSquareText className="size-7" />}</span><h2 className="text-lg font-semibold text-white">{view === 'contacts' ? 'Tu base de contactos' : 'Tu bandeja de conversaciones'}</h2><p className="max-w-sm text-sm leading-relaxed text-slate-400">Conectá Instagram y recibí mensajes directos para organizar las personas que interactúan con tu negocio.</p><Link className={smallButton} href="/portal/instagram?view=settings">Ver configuración</Link></section>;
}

export function ContactAvatar({ contact }: { contact: Pick<FlowContact, 'displayName' | 'instagramScopedId'> }) {
  return <span className="grid size-9 shrink-0 place-items-center rounded-full bg-indigo-500/13 text-sm font-semibold uppercase text-indigo-300">{contact.displayName ? contact.displayName.slice(0, 2) : <UserRound className="size-4" />}</span>;
}

export function ContactSearch({ view, query, filter, segment }: { view: 'contacts' | 'inbox'; query: string; filter?: string; segment?: string }) {
  return <form method="get" action="/portal/instagram" className="flex gap-2"><input type="hidden" name="view" value={view}/>{segment && <input type="hidden" name="segment" value={segment}/>} {filter && <input type="hidden" name="filter" value={filter}/>}<label className="relative min-w-0 grow"><Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-slate-500"/><input name="q" title="También podés usar tag:cliente o campo:interes=precio" aria-label="Buscar contactos" placeholder={view === 'inbox' ? 'Nombre, etiqueta o mensaje…' : 'Nombre, ID o etiqueta…'} defaultValue={query} className="w-full rounded-lg border border-white/10 bg-[#121420] py-2 pl-9 pr-3 text-sm text-slate-100" maxLength={100}/></label><button className={smallButton}>Buscar</button>{query && <Link aria-label="Limpiar búsqueda" className={smallButton} href={contactUrl(view, { filter, segment })}><X className="size-4"/></Link>}</form>;
}

export function ContactPagination({ view, page, total, query, filter, contactId, segment }: { view: 'contacts' | 'inbox'; page: number; total: number; query: string; filter?: string; contactId?: string; segment?: string }) {
  return <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 px-4 py-3 text-xs text-slate-400"><span>{total ? `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} de ${total}` : 'Sin resultados'}</span><div className="flex gap-2">{page > 1 && <Link className={smallButton} aria-label="Página anterior" href={contactUrl(view, { page: page - 1, q: query, filter, contact: contactId, segment })}><ChevronLeft className="size-4"/></Link>}{page * pageSize < total && <Link className={smallButton} aria-label="Página siguiente" href={contactUrl(view, { page: page + 1, q: query, filter, contact: contactId, segment })}><ChevronRight className="size-4"/></Link>}</div></div>;
}

export async function inboxAssigneeOptions(context: FlowWorkspaceContext) {
  const members = context.canReply && !context.review ? await portalDb.flowWorkspaceMembership.findMany({ where: { workspaceId: context.workspaceId, role: { in: ['ADMIN', 'AGENT', 'OWNER'] }, member: { disabled: false } }, select: { memberId: true, member: { select: { email: true } } } }) : [];
  const owner = context.canReply && !context.review ? await portalDb.portalMember.findUnique({ where: { id: context.ownerId }, select: { email: true } }) : null;
  const options = members.map(member => ({ id: member.memberId, name: member.member.email }));
  if (owner && !options.some(option => option.id === context.ownerId)) options.unshift({ id: context.ownerId, name: owner.email });
  return options;
}

export async function ContactProfile({ contact, context }: { contact: FlowContact; context: FlowWorkspaceContext }) {
  const fields = visibleContactFields(contact.fields);
  const customFields = Object.fromEntries(Object.entries(fields).filter(([key]) => !['email', 'phone'].includes(key.toLowerCase())));
  const options = await inboxAssigneeOptions(context);
  return <aside className={`${panel} min-w-0 space-y-4 p-4 sm:p-5`}><div className="flex items-center gap-3"><ContactAvatar contact={contact}/><div className="min-w-0"><h3 className="break-words text-sm font-semibold text-white">{contactName(contact)}</h3><p className="text-xs text-slate-400">Contacto de Instagram</p></div></div>{contact.automationOptedOut && <p className="rounded-lg border border-amber-400/20 bg-amber-500/8 p-2 text-xs text-amber-200">El contacto solicitó la baja de automatizaciones.</p>}{context.canReply && options.length > 0 && <ContactAssignee key={`assignee:${contact.id}`} contactId={contact.id} connectionId={contact.connectionId} options={options} current={contact.assignedMemberId}/>}<ContactEditor key={contact.id} contactId={contact.id} connectionId={contact.connectionId} displayName={contact.displayName ?? ''} notes={contact.notes} tags={contact.tags} email={typeof fields.email === 'string' ? fields.email : ''} phone={typeof fields.phone === 'string' ? fields.phone : ''} allowed={context.canReply} deleteAllowed={context.isOwner || context.role === 'ADMIN'}/><ContactCustomFields key={`fields:${contact.id}`} contactId={contact.id} connectionId={contact.connectionId} fields={customFields} allowed={context.canReply}/></aside>;
}

export async function ContactsPanel({ connectionId, contactId, page: requested, query: raw, segment: requestedSegment }: ContactPanelProps) {
  const context = await requireFlowWorkspace();
  const connection = await contactConnection(connectionId, context);
  if (!connection) return <ContactEmpty view="contacts"/>;
  const query = contactQuery(raw);
  const base = { connectionId: connection.id, authorizationAt: connection.authorizedAt };
  const segments = await loadSegments(connection.id, connection.authorizedAt);
  const { selected: active, where: segmentFilter } = selectedSegmentFilter(segments, requestedSegment);
  const where = { ...base, AND: [contactSearchWhere(query), segmentFilter] };
  const scope = { workspaceId: context.workspaceId, connectionId: connection.id, authorizationAt: connection.authorizedAt.toISOString() };
  const options = context.canReply ? await inboxAssigneeOptions(context) : [];
  const total = await portalDb.flowContact.count({ where });
  const page = Math.min(pageNumber(requested), Math.max(1, Math.ceil(total / pageSize)));
  const rows = await portalDb.flowContact.findMany({ where, orderBy: [{ lastInboundAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize });
  const selected = typeof contactId === 'string' ? await portalDb.flowContact.findFirst({ where: { ...base, id: contactId } }) : null;
  const tableRows = rows.map(row => ({ id: row.id, name: contactName(row), displayName: row.displayName, tags: row.tags, updated: row.lastInboundAt?.toLocaleDateString('es-AR') ?? '—', profileUrl: contactUrl('contacts', { contact: row.id, q: query, page, segment: active?.id }), inboxUrl: contactUrl('inbox', { contact: row.id }), status: row.status, automationOptedOut: row.automationOptedOut }));
  return <div className={`grid items-start gap-5 ${selected ? 'xl:grid-cols-[minmax(0,1fr)_minmax(250px,320px)]' : ''}`}><section className={`${panel} min-w-0 overflow-hidden`}><div className="space-y-3 p-4 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-lg font-semibold text-white">Contactos</h2><p className="mt-1 text-xs text-slate-400">{total} personas que iniciaron un DM con tu negocio</p></div>{(context.isOwner || context.role === 'ADMIN') && !context.review && <a className={smallButton} title="Exportar hasta 10.000 contactos de esta cuenta" href="/api/flow/export?type=contacts"><Download className="mr-1 size-4"/> Exportar</a>}</div><ContactSearch view="contacts" query={query} segment={active?.id}/><ContactSegmentTools segments={segments} active={active} query={query} scope={scope} canManage={!context.review && ['OWNER','ADMIN'].includes(context.role)}/></div><ContactTable key={`${connection.id}:${connection.authorizedAt.toISOString()}:${page}:${query}:${active?.id ?? ''}`} rows={tableRows} selectedId={selected?.id} canReply={context.canReply && !context.review} scope={scope} options={options} emptyText={query || active ? 'No encontramos contactos con esos filtros.' : 'Los contactos se crean cuando recibís mensajes directos.'}/><ContactPagination view="contacts" total={total} page={page} query={query} segment={active?.id} contactId={selected?.id}/></section>{selected && <ContactProfile contact={selected} context={context}/>}</div>;
}

export default ContactsPanel;
