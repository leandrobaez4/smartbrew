import { portalSession, portalDb } from '@/lib/portal';
import { getFlowWorkspaceContext } from '@/lib/flow-workspace';
import { visibleContactFields } from '@/app/portal/instagram/contact-fields';
import { flowAnalyticsPeriod, readFlowAnalytics } from '@/lib/flow-analytics';

export const dynamic = 'force-dynamic';
function csvCell(value: string | number | Date | null) {
  const text = value instanceof Date ? value.toISOString() : String(value ?? '');
  const protectedText = /^[\s]*[=+\-@]|^[\t\r\n]/.test(text) ? `'${text}` : text;
  return `"${protectedText.replaceAll('"','""')}"`;
}
function csv(rows: (string | number | Date | null)[][], filename: string) {
  return new Response('\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n'), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${filename}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}
export async function GET(request: Request) {
  const session = await portalSession();
  if (!session) return new Response('No autorizado', { status: 401 });
  const context = await getFlowWorkspaceContext(session);
  if (!context || !['OWNER','ADMIN'].includes(context.role) || context.review) return new Response('No autorizado', { status: 403 });
  const params = new URL(request.url).searchParams;
  const type = params.get('type');
  const connection = await portalDb.instagramConnection.findUnique({ where: { memberId: context.ownerId }, select: { id: true, authorizedAt: true } });
  if (!connection) return new Response('Conexión no disponible', { status: 404 });
  if (type === 'contacts') {
    const contacts = await portalDb.flowContact.findMany({ where: { connectionId: connection.id, authorizationAt: connection.authorizedAt }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: 10000, select: { displayName: true, instagramScopedId: true, tags: true, status: true, lastInboundAt: true, notes: true, fields: true, automationPaused: true, automationOptedOut: true, createdAt: true, updatedAt: true } });
    return csv([['Nombre', 'ID Instagram', 'Email', 'Teléfono', 'Etiquetas', 'Estado', 'Último mensaje', 'Notas', 'Pausa manual', 'Baja de automatizaciones', 'Creado', 'Actualizado', 'Campos personalizados (JSON)'], ...contacts.map(c => { const fields = visibleContactFields(c.fields); const { email, phone, ...custom } = fields; return [c.displayName, c.instagramScopedId, email ?? null, phone ?? null, c.tags.join('; '), c.status, c.lastInboundAt, c.notes, c.automationPaused ? 'Sí' : 'No', c.automationOptedOut ? 'Sí' : 'No', c.createdAt, c.updatedAt, JSON.stringify(custom)]; })], 'flow-contactos.csv');
  }
  if (type === 'catalog') {
    const products = await portalDb.flowCatalogProduct.findMany({ where: { connectionId: connection.id }, orderBy: { name: 'asc' } });
    return csv([['Producto','Descripción','Precio','Disponibilidad','URL','ID publicación'], ...products.map(p => [p.name,p.description,p.price,p.availability,p.url,p.mediaId])], 'flow-catalogo.csv');
  }
  if (type === 'analytics') {
    const period = flowAnalyticsPeriod(params.get('period'));
    const { since, now, clickSince, metrics, events, contactGroups, inbox, runs, automations, media, links } = await readFlowAnalytics(connection.id, connection.authorizedAt, period, new Date());
    const rows: (string | number | Date | null)[][] = [
      ['Sección','Métrica','Estado/Detalle','Cantidad','Desde','Hasta'],
      ...events.map(event => ['Eventos', event.kind, event.status, event._count._all, since, now]),
      ...inbox.map(message => ['Inbox', `${message.direction} ${message.origin}`, message.status, message._count._all, since, now]),
      ...automations.flatMap(flow => {
        const groups = runs.filter(run => run.automationId === flow.id);
        return groups.length ? groups.map(run => ['Automatización', flow.title, run.status, run._count._all, since, now]) : [['Automatización', flow.title, 'Sin ejecuciones', 0, since, now]];
      }),
      ...automations.map(flow => ['Enlaces', flow.title, 'Solicitudes de redirección UTC (incluye vistas previas)', links.filter(link => link.automationId === flow.id).reduce((total, link) => total + link.count, 0), clickSince, now]),
      ...links.map(link => ['Destino', link.destination, automations.find(flow => flow.id === link.automationId)?.title ?? 'Automatización', link.count, clickSince, now]),
      ...media.map(post => ['Publicación', post.mediaId, 'Interacciones privadas registradas', post._count._all, since, now]),
      ...contactGroups.map(group => ['Contactos actuales', group.status, group.automationPaused ? 'Pausada' : 'Disponible', group._count._all, connection.authorizedAt, now]),
      ['Contactos actuales','Total',null,metrics.contacts,connection.authorizedAt,now],
      ['Contactos actuales','Email con formato válido',null,metrics.emails,connection.authorizedAt,now],
      ['Contactos actuales','Teléfono con formato válido',null,metrics.phones,connection.authorizedAt,now],
    ];
    return csv(rows, `flow-actividad-${period}d.csv`);
  }
  return new Response('Formato no disponible', { status: 400 });
}
