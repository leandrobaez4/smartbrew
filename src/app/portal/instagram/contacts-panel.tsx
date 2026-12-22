import Link from 'next/link';
import type { Prisma, FlowContact } from '@prisma/client';
import { Search, UsersRound, ChevronLeft, ChevronRight, MessageSquareText, UserRound, Download } from 'lucide-react';
import { portalDb } from '@/lib/portal';
import { requireFlowWorkspace, type FlowWorkspaceContext } from '@/lib/flow-workspace';
import { ContactEditor, ContactAssignee, ContactCustomFields } from './inbox-forms';
import { contactSegment, visibleContactFields } from './contact-fields';

export type ContactPanelProps = { connectionId: string | null; contactId?: string; page?: string; query?: string; filter?: string; threadPage?: string };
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
  return portalDb.instagramConnection.findFirst({ where: { id: connectionId, memberId: context.ownerId }, select: { id: true, authorizedAt: true, expiresAt: true, username: true, webhookSubscribed: true, grantedScopes: true } });
}

export function ContactEmpty({ view }: { view: 'contacts' | 'inbox' }) {
  return <section className={`${panel} grid justify-items-center gap-3 px-6 py-12 text-center`}><span className="grid size-14 place-items-center rounded-2xl bg-indigo-500/12 text-indigo-300">{view === 'contacts' ? <UsersRound className="size-7" /> : <MessageSquareText className="size-7" />}</span><h2 className="text-lg font-semibold text-white">{view === 'contacts' ? 'Tu base de contactos' : 'Tu bandeja de conversaciones'}</h2><p className="max-w-sm text-sm leading-relaxed text-slate-400">Conectá Instagram y recibí mensajes directos para organizar las personas que interactúan con tu negocio.</p><Link className={smallButton} href="/portal/instagram?view=settings">Ver configuración</Link></section>;
}

export function ContactAvatar({ contact }: { contact: Pick<FlowContact, 'displayName' | 'instagramScopedId'> }) {
  return <span className="grid size-9 shrink-0 place-items-center rounded-full bg-indigo-500/13 text-sm font-semibold uppercase text-indigo-300">{contact.displayName ? contact.displayName.slice(0, 2) : <UserRound className="size-4" />}</span>;
}

export function ContactSearch({ view, query, filter }: { view: 'contacts' | 'inbox'; query: string; filter?: string }) {
  return <form method="get" action="/portal/instagram" className="flex gap-2"><input type="hidden" name="view" value={view}/>{filter && <input type="hidden" name="filter" value={filter}/>}<label className="relative min-w-0 grow"><Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-slate-500"/><input name="q" aria-label="Buscar contactos" placeholder="Nombre, ID o etiqueta…" defaultValue={query} className="w-full rounded-lg border border-white/10 bg-[#121420] py-2 pl-9 pr-3 text-sm text-slate-100" maxLength={100}/></label><button className={smallButton}>Buscar</button></form>;
}

export function ContactPagination({ view, page, total, query, filter, contactId }: { view: 'contacts' | 'inbox'; page: number; total: number; query: string; filter?: string; contactId?: string }) {
  return <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 px-4 py-3 text-xs text-slate-400"><span>{total ? `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} de ${total}` : 'Sin resultados'}</span><div className="flex gap-2">{page > 1 && <Link className={smallButton} aria-label="Página anterior" href={contactUrl(view, { page: page - 1, q: query, filter, contact: contactId })}><ChevronLeft className="size-4"/></Link>}{page * pageSize < total && <Link className={smallButton} aria-label="Página siguiente" href={contactUrl(view, { page: page + 1, q: query, filter, contact: contactId })}><ChevronRight className="size-4"/></Link>}</div></div>;
}

export async function ContactProfile({ contact, context }: { contact: FlowContact; context: FlowWorkspaceContext }) {
  const fields = visibleContactFields(contact.fields);
  const customFields = Object.fromEntries(Object.entries(fields).filter(([key]) => !['email', 'phone'].includes(key.toLowerCase())));
  const members = context.canReply && !context.review ? await portalDb.flowWorkspaceMembership.findMany({ where: { workspaceId: context.workspaceId, role: { in: ['ADMIN', 'AGENT', 'OWNER'] }, member: { disabled: false } }, select: { memberId: true, member: { select: { email: true } } } }) : [];
  const owner = context.canReply && !context.review ? await portalDb.portalMember.findUnique({ where: { id: context.ownerId }, select: { email: true } }) : null;
  const options = members.map(member => ({ id: member.memberId, name: member.member.email }));
  if (owner && !options.some(option => option.id === context.ownerId)) options.unshift({ id: context.ownerId, name: owner.email });
  return <aside className={`${panel} min-w-0 space-y-4 p-4 sm:p-5`}><div className="flex items-center gap-3"><ContactAvatar contact={contact}/><div className="min-w-0"><h3 className="break-words text-sm font-semibold text-white">{contactName(contact)}</h3><p className="text-xs text-slate-400">Contacto de Instagram</p></div></div><ContactEditor key={contact.id} contactId={contact.id} connectionId={contact.connectionId} displayName={contact.displayName ?? ''} notes={contact.notes} tags={contact.tags} email={typeof fields.email === 'string' ? fields.email : ''} phone={typeof fields.phone === 'string' ? fields.phone : ''} allowed={context.canReply} deleteAllowed={context.isOwner || context.role === 'ADMIN'}/><ContactCustomFields key={`fields:${contact.id}`} contactId={contact.id} connectionId={contact.connectionId} fields={customFields} allowed={context.canReply}/>{context.canReply && options.length > 0 && <ContactAssignee key={`assignee:${contact.id}`} contactId={contact.id} connectionId={contact.connectionId} options={options} current={contact.assignedMemberId}/>}</aside>;
}

export async function ContactsPanel({ connectionId, contactId, page: requested, query: raw }: ContactPanelProps) {
  const context = await requireFlowWorkspace();
  const connection = await contactConnection(connectionId, context);
  if (!connection) return <ContactEmpty view="contacts"/>;
  const query = contactQuery(raw);
  const base = { connectionId: connection.id, authorizationAt: connection.authorizedAt };
  const where = { ...base, ...contactSearchWhere(query) };
  const total = await portalDb.flowContact.count({ where });
  const page = Math.min(pageNumber(requested), Math.max(1, Math.ceil(total / pageSize)));
  const rows = await portalDb.flowContact.findMany({ where, orderBy: [{ lastInboundAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize });
  const selected = typeof contactId === 'string' ? await portalDb.flowContact.findFirst({ where: { ...base, id: contactId } }) : null;
  return <div className={`grid items-start gap-5 ${selected ? 'xl:grid-cols-[minmax(0,1fr)_minmax(250px,320px)]' : ''}`}><section className={`${panel} min-w-0 overflow-hidden`}><div className="space-y-4 p-4 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-lg font-semibold text-white">Contactos</h2><p className="mt-1 text-xs text-slate-400">{total} personas que iniciaron un DM con tu negocio</p></div><span className="grid size-10 place-items-center rounded-xl bg-indigo-500/12 text-indigo-300"><UsersRound className="size-5"/></span></div><ContactSearch view="contacts" query={query}/><p className="text-xs leading-relaxed text-slate-400">Segmentá usando <code className="text-indigo-300">tag:cliente</code> o <code className="text-indigo-300">campo:interes=precio</code>.</p>{(context.isOwner || context.role === 'ADMIN') && !context.review && <div className="flex flex-wrap items-center gap-2"><a className={smallButton} href="/api/flow/export?type=contacts"><Download className="mr-1 size-4"/> Exportar contactos</a><span className="text-xs text-slate-400">Hasta 10.000 contactos de esta cuenta.</span></div>}</div><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-y border-white/8 bg-[#141622] text-xs text-slate-400"><tr><th className="px-4 py-3 font-medium">Contacto</th><th className="px-4 py-3 font-medium">Etiquetas</th><th className="px-4 py-3 font-medium">Último mensaje</th><th className="px-4 py-3 font-medium">Acciones</th></tr></thead><tbody className="divide-y divide-white/8">{rows.map(row => <tr key={row.id} className={`${selected?.id === row.id ? 'bg-indigo-500/8' : 'hover:bg-white/3'}`}><td className="px-4 py-3"><Link className="flex items-center gap-2 font-medium text-white" href={contactUrl('contacts', { contact: row.id, q: query, page })}><ContactAvatar contact={row}/><span>{contactName(row)}</span></Link></td><td className="px-4 py-3"><div className="flex flex-wrap gap-1">{row.tags.map(tag => <span key={tag} className="rounded-full bg-indigo-500/12 px-2 py-1 text-xs text-indigo-200">{tag}</span>)}{!row.tags.length && <span className="text-xs text-slate-500">Sin etiquetas</span>}</div></td><td className="whitespace-nowrap px-4 py-3 text-xs text-slate-400">{row.lastInboundAt?.toLocaleDateString('es-AR') ?? '—'}</td><td className="px-4 py-3"><Link className={smallButton} href={contactUrl('inbox', { contact: row.id })}>Conversación</Link></td></tr>)}</tbody></table>{!rows.length && <p className="p-10 text-center text-sm text-slate-400">{query ? 'No encontramos contactos con esa búsqueda.' : 'Los contactos se crean cuando recibís mensajes directos.'}</p>}</div><ContactPagination view="contacts" total={total} page={page} query={query} contactId={selected?.id}/></section>{selected && <ContactProfile contact={selected} context={context}/>}</div>;
}

export default ContactsPanel;
