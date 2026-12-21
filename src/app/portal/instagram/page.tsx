import Link from 'next/link';
import { headers } from 'next/headers';
import { Camera, CircleAlert, Workflow } from 'lucide-react';
import { portalDb, requirePortal } from '@/lib/portal';
import { instagramLoginConfig, INSTAGRAM_BASIC_SCOPE, INSTAGRAM_PUBLISH_SCOPE } from '@/lib/instagram-login';
import { instagramPortalOriginForHost } from '@/lib/instagram-portal-origin';
import AutomationPanel, { ActivityPanel, card, displayDate, EmptyActivity, primaryButton } from './automation-panel';
import DashboardShell, { dashboardHref, type DashboardView, viewLabels } from './dashboard-shell';
import Overview from './overview';
import { AccountSettings, ReviewSettings } from './account-settings';

export const dynamic = 'force-dynamic';

const messages: Record<string, string> = {
  connected: 'Cuenta conectada. Perfil obtenido de la API de Instagram. Comprobá los permisos y habilitá la recepción para comenzar.',
  refreshed: 'Información actualizada desde Instagram.',
  disconnected: 'Conexión, token, reglas e historial eliminados del portal. Para retirar también la autorización en Instagram, seguí los pasos indicados en Configuración.',
  configuration: 'El administrador debe completar la configuración de Instagram Login.',
  denied: 'No autorizaste la conexión. Podés intentarlo de nuevo.',
  failed: 'No se pudo conectar. Revisá los permisos, la configuración de Meta o si la cuenta ya está vinculada a otro acceso.',
  invalid_state: 'La autorización venció o no corresponde a esta sesión. Iniciá la conexión nuevamente.',
  reserved: 'Esta cuenta está reservada para la automatización de SmartBrew. Usá otra cuenta profesional.',
  revoked: 'Instagram revocó o eliminó esta autorización mientras se completaba la conexión. Iniciá una autorización nueva si querés volver a conectar la cuenta.',
  reconnect: 'No pudimos actualizar el perfil. Volvé a autorizar la cuenta.',
  authorization_changed: 'Confirmá la nueva autorización para la cuenta actual antes de continuar.',
};
const subtitles: Record<DashboardView, string> = {
  overview: 'Gestioná tus conversaciones y seguí el rendimiento de tus automatizaciones de Instagram.',
  automations: 'Creá reglas de respuesta para mensajes directos y comentarios de tu cuenta.',
  activity: 'Revisá las interacciones entrantes, sus respuestas y los mensajes que requieren atención.',
  settings: 'Administrá la conexión y los permisos de tu perfil profesional.',
  review: 'Verificá el permiso de publicación con tu acceso de revisión.',
};

export default async function InstagramPage({ searchParams }: { searchParams: Promise<{ status?: string; view?: string; filter?: string }> }) {
  const session = await requirePortal();
  const review = Boolean(session.member.reviewExpiresAt);
  const now = new Date();
  const since = new Date(now.getTime() - 30 * 86400_000);
  const [{ status, view: requestedView, filter }, attempt, connection] = await Promise.all([
    searchParams,
    review ? portalDb.reviewPublication.findUnique({ where: { memberId: session.memberId } }) : null,
    portalDb.instagramConnection.findUnique({ where: { memberId: session.memberId }, select: {
      id: true, username: true, instagramId: true, expiresAt: true, authorizedAt: true, updatedAt: true, grantedScopes: true,
      webhookSubscribed: true, automationEnabled: true,
      rules: { select: { id: true, kind: true, keyword: true, responseText: true, publicReplyText: true, enabled: true, updatedAt: true }, orderBy: { createdAt: 'asc' } },
      events: { where: { createdAt: { gte: since } }, orderBy: { createdAt: 'desc' }, take: 50, select: {
        id: true, kind: true, text: true, senderId: true, mediaId: true, status: true, responseText: true, occurredAt: true, messageId: true, publicReplyStatus: true, authorizationAt: true,
      } },
    } }),
  ]);
  let view: DashboardView = 'overview';
  if (typeof requestedView === 'string' && Object.hasOwn(viewLabels, requestedView) && (requestedView !== 'review' || review)) {
    view = requestedView as DashboardView;
  } else if (review && connection?.grantedScopes.includes(INSTAGRAM_PUBLISH_SCOPE) && status === 'connected') {
    view = 'review';
  } else if (['refreshed', 'disconnected', 'reconnect', 'authorization_changed'].includes(status ?? '')) {
    view = 'settings';
  }
  const groups = connection && view === 'overview' ? await portalDb.instagramAutomationEvent.groupBy({ by: ['kind', 'status'], where: { connectionId: connection.id, createdAt: { gte: since } }, _count: { _all: true } }) : [];
  let configured = true;
  try {
    const origin = instagramPortalOriginForHost((await headers()).get('host'));
    if (!origin) throw new Error('Invalid portal origin');
    instagramLoginConfig(origin);
  } catch { configured = false; }
  const connected = Boolean(connection && connection.expiresAt > now && connection.grantedScopes.includes(INSTAGRAM_BASIC_SCOPE));
  const statusMessage = typeof status === 'string' && Object.hasOwn(messages, status) ? messages[status] : undefined;
  return <DashboardShell view={view} review={review} email={session.member.email} username={connection?.username} connected={connected} reviewExpiresAt={session.member.reviewExpiresAt ? displayDate(session.member.reviewExpiresAt) : undefined} subtitle={subtitles[view]}>
    {statusMessage && <p role="status" className="rounded-xl border border-indigo-500/20 bg-indigo-500/10 px-4 py-3 text-sm leading-relaxed text-indigo-100">{statusMessage}</p>}
    {!configured && <p role="alert" className="flex items-center gap-2 rounded-xl border border-amber-500/20 bg-amber-500/8 p-4 text-sm text-amber-200"><CircleAlert className="size-5 shrink-0" />Conexión no disponible. Falta configuración del servidor.</p>}
    {view === 'overview' && <Overview connection={connection} now={now} groups={groups} review={review} />}
    {view === 'automations' && (connection ? <AutomationPanel key={`${connection.id}:${connection.authorizedAt.toISOString()}`} connection={connection} now={now} /> : <section className={card}><div className="flex flex-col items-center gap-3 px-4 py-9 text-center"><span className="grid size-14 place-items-center rounded-2xl bg-indigo-500/10 text-indigo-300"><Workflow className="size-7" /></span><h2 className="text-lg font-semibold text-white">Conectá Instagram para crear automatizaciones</h2><p className="max-w-sm text-sm leading-relaxed text-slate-400">Vinculá tu cuenta profesional y configurá la recepción para crear reglas de mensajes y comentarios.</p><Link href={dashboardHref('settings')} className={primaryButton}><Camera className="size-4" />Conectar Instagram</Link></div></section>)}
    {view === 'activity' && (connection ? <ActivityPanel connection={connection} now={now} filter={filter} /> : <section className={card}><EmptyActivity /></section>)}
    {view === 'settings' && <AccountSettings connection={connection} configured={configured} now={now} />}
    {view === 'review' && review && <ReviewSettings connection={connection} configured={configured} now={now} attempt={attempt} />}
  </DashboardShell>;
}
