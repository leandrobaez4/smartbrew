import Link from 'next/link';
import { headers } from 'next/headers';
import { Camera, CircleAlert, Workflow } from 'lucide-react';
import { portalDb } from '@/lib/portal';
import { getFlowWorkspaces, requireFlowWorkspace } from '@/lib/flow-workspace';
import { WorkspaceSettings, WorkspaceSwitcher } from './workspace-panel';
import { InboxPanel } from './inbox-panel';
import { ContactsPanel } from './contacts-panel';
import { FlowPanel } from './flows-panel';
import { FlowSectionNav, FlowSequences, FlowStarters } from './flow-starters';
import { KnowledgePanel, CatalogPanel } from './knowledge-panel';
import { FlowAnalytics } from './flow-analytics';
import { IntegrationsPanel } from './integrations-panel';
import { instagramLoginConfig, hasInstagramBasicScope, INSTAGRAM_PUBLISH_SCOPE } from '@/lib/instagram-login';
import { instagramUnifiedConfig } from '@/lib/instagram-unified-login';
import { instagramPortalOriginForHost } from '@/lib/instagram-portal-origin';
import AutomationPanel, { ActivityPanel, card, displayDate, EmptyActivity, primaryButton } from './automation-panel';
import DashboardShell, { dashboardHref, type DashboardView } from './dashboard-shell';
import Overview from './overview';
import { AccountSettings, FollowerSetup, ReviewSettings } from './account-settings';

export const dynamic = 'force-dynamic';

const messages: Record<string, string> = {
  connected: 'Cuenta conectada. Perfil obtenido de la API de Instagram. Comprobá los permisos y habilitá la recepción para comenzar.',
  unified_connected: 'La cuenta se conectó con el acceso unificado de Meta. Revisá la recepción y volvé a activar las automatizaciones cuando estén listas.',
  unified_multiple_accounts: 'Elegí una sola cuenta profesional durante la autorización de Meta. Volvé a intentar.',
  unified_account_mismatch: 'Seleccioná la misma cuenta de Instagram que ya tenés conectada. Tus datos y automatizaciones se conservaron.',
  unified_insufficient_permissions: 'Meta no concedió los permisos de perfil, mensajes y comentarios necesarios. Volvé a autorizar la conexión.',
  unified_failed: 'No pudimos completar el acceso unificado de Meta. Revisá la configuración y los permisos de tu cuenta.',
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
  flows: 'Creá respuestas, organizá tus flujos y seguí tus conversaciones automáticas.',
  inbox: 'Atendé conversaciones y retomá el control de los mensajes.',
  contacts: 'Organizá los contactos de Instagram, sus etiquetas y datos.',
  knowledge: 'Configurá respuestas aprobadas y el reconocimiento de intención.',
  catalog: 'Gestioná los productos y enlaces de tu negocio.',
  analytics: 'Medí la actividad y las ejecuciones de tus automatizaciones.',
  integrations: 'Gestioná el canal y exportá los datos de tu negocio.',
  team: 'Administrá los espacios de trabajo y el acceso de tu equipo.',
  automations: 'Creá reglas de respuesta para mensajes directos y comentarios de tu cuenta.',
  activity: 'Revisá las interacciones entrantes, sus respuestas y los mensajes que requieren atención.',
  settings: 'Administrá la conexión y los permisos de tu perfil profesional.',
  review: 'Verificá el permiso de publicación con tu acceso de revisión.',
};

export default async function InstagramPage({ searchParams }: { searchParams: Promise<{ status?: string; view?: string; filter?: string; contact?: string; page?: string; q?: string; threadPage?: string; flow?: string; duplicate?: string; period?: string; template?: string; category?: string; advanced?: string; folder?: string; state?: string; trigger?: string; segment?: string; section?: string; sort?: string; direction?: string; layout?: string }> }) {
  const context = await requireFlowWorkspace();
  const { session, review, isOwner, canManage } = context;
  const allowedViews: DashboardView[] = review ? ['overview', 'automations', 'activity', 'settings', 'review'] : ['overview', 'inbox', 'contacts', 'analytics', 'team', ...(canManage ? ['flows', 'knowledge', 'catalog', 'integrations'] as const : []), ...(isOwner ? ['automations', 'activity', 'settings'] as const : [])];
  const now = new Date();
  const since = new Date(now.getTime() - 30 * 86400_000);
  const [{ status, view: requestedView, filter, contact, page, q, threadPage, flow, duplicate, period, template, category, advanced, folder, state, trigger, segment, section, sort, direction, layout }, attempt, connection, workspaces] = await Promise.all([
    searchParams,
    review ? portalDb.reviewPublication.findUnique({ where: { memberId: session.memberId } }) : null,
    portalDb.instagramConnection.findUnique({ where: { memberId: context.ownerId }, select: {
      id: true, username: true, instagramId: true, expiresAt: true, loginType: true, clientBusinessId: true, authorizedAt: true, updatedAt: true, grantedScopes: true,
      webhookSubscribed: true, automationEnabled: true,
      flowAutomations: { where: { enabled: true, publishedVersionId: { not: null } }, select: { id: true } },
      flowAiSettings: { select: { enabled: true } },
      rules: { select: { id: true, kind: true, keyword: true, responseText: true, publicReplyText: true, enabled: true, updatedAt: true }, orderBy: { createdAt: 'asc' } },
      events: { where: { createdAt: { gte: since } }, orderBy: { createdAt: 'desc' }, take: 50, select: {
        id: true, kind: true, text: true, senderId: true, mediaId: true, status: true, responseText: true, occurredAt: true, messageId: true, publicReplyStatus: true, authorizationAt: true,
      } },
    } }),
    getFlowWorkspaces(session),
  ]);
  let view: DashboardView = 'overview';
  if (typeof requestedView === 'string' && allowedViews.includes(requestedView as DashboardView)) {
    view = requestedView as DashboardView;
  } else if (review && connection?.grantedScopes.includes(INSTAGRAM_PUBLISH_SCOPE) && status === 'connected') {
    view = 'review';
  } else if (isOwner && ['refreshed', 'disconnected', 'reconnect', 'authorization_changed'].includes(status ?? '')) {
    view = 'settings';
  }
  const groups = connection && view === 'overview' ? await portalDb.instagramAutomationEvent.groupBy({ by: ['kind', 'status'], where: { connectionId: connection.id, createdAt: { gte: since } }, _count: { _all: true } }) : [];
  let configured = false;
  let unifiedConfigured = false;
  const origin = instagramPortalOriginForHost((await headers()).get('host'));
  if (origin) {
    try { instagramLoginConfig(origin); configured = true; } catch { /* Legacy authorization unavailable. */ }
    if (!review) {
      try { instagramUnifiedConfig(origin); unifiedConfigured = true; } catch { /* Optional Unified Login configuration. */ }
    }
  }
  const connected = Boolean(connection && connection.expiresAt > now && hasInstagramBasicScope(connection.grantedScopes, connection.loginType));
  const isFollowerSetup = view === 'flows' && flow === 'followers';
  const statusMessage = isFollowerSetup && status === 'configuration' ? 'El administrador debe completar la configuración del acceso unificado de Meta.' : isFollowerSetup && status === 'reconnect' ? 'Volvé a autorizar tu cuenta profesional con Meta.' : typeof status === 'string' && Object.hasOwn(messages, status) ? messages[status] : undefined;
  const needsFollowerReauthorization = ['reconnect', 'denied', 'failed', 'invalid_state', 'revoked', 'authorization_changed', 'unified_failed', 'unified_multiple_accounts', 'unified_account_mismatch', 'unified_insufficient_permissions'].includes(status ?? '');
  const clientConnection = connection;
  const connectedScope = connection ? { connectionId: connection.id, workspaceId: context.workspaceId } : null;
  const knowledgeEntries = connection && view === 'knowledge' ? await portalDb.flowKnowledgeEntry.findMany({ where: { connectionId: connection.id }, orderBy: { createdAt: 'desc' } }) : [];
  const products = connection && view === 'catalog' ? await portalDb.flowCatalogProduct.findMany({ where: { connectionId: connection.id }, orderBy: { name: 'asc' } }) : [];
  const needsConnection = ['knowledge', 'catalog', 'analytics'].includes(view) && !connection;
  return <DashboardShell allowedViews={allowedViews} workspaceSwitcher={!review && <WorkspaceSwitcher context={context} workspaces={workspaces} />} view={view} review={review} email={session.member.email} username={connection?.username} connected={connected} reviewExpiresAt={session.member.reviewExpiresAt ? displayDate(session.member.reviewExpiresAt) : undefined} subtitle={view === 'flows' ? '' : subtitles[view]}>
    {statusMessage && <p role="status" className="rounded-xl border border-indigo-500/20 bg-indigo-500/10 px-4 py-3 text-sm leading-relaxed text-indigo-100">{statusMessage}</p>}
    {!isFollowerSetup && !(connection?.loginType === 'UNIFIED' ? unifiedConfigured : configured) && <p role="alert" className="flex items-center gap-2 rounded-xl border border-amber-500/20 bg-amber-500/8 p-4 text-sm text-amber-200"><CircleAlert className="size-5 shrink-0" />Conexión no disponible. Falta configuración del servidor.</p>}
    {view === 'overview' && <Overview connection={clientConnection} now={now} groups={groups} review={review} isOwner={isOwner} canManage={canManage} email={session.member.email} />}
    {view === 'automations' && (connection ? <AutomationPanel key={`${connection.id}:${connection.authorizedAt.toISOString()}`} connection={clientConnection!} now={now} /> : <section className={card}><div className="flex flex-col items-center gap-3 px-4 py-9 text-center"><span className="grid size-14 place-items-center rounded-2xl bg-indigo-500/10 text-indigo-300"><Workflow className="size-7" /></span><h2 className="text-lg font-semibold text-white">Conectá Instagram para crear automatizaciones</h2><p className="max-w-sm text-sm leading-relaxed text-slate-400">Vinculá tu cuenta profesional y configurá la recepción para crear reglas de mensajes y comentarios.</p><Link href={dashboardHref('settings')} className={primaryButton}><Camera className="size-4" />Conectar Instagram</Link></div></section>)}
    {view === 'activity' && (connection ? <ActivityPanel connection={connection} now={now} filter={filter} /> : <section className={card}><EmptyActivity /></section>)}
    {view === 'settings' && <AccountSettings connection={connection} configured={configured} unifiedConfigured={unifiedConfigured} now={now} needsReauthorization={status === 'reconnect'} />}
    {view === 'team' && <WorkspaceSettings context={context} />}
    {view === 'inbox' && <InboxPanel connectionId={connection?.id ?? null} contactId={contact} page={page} query={q} filter={filter} threadPage={threadPage} segment={typeof segment === 'string' ? segment : undefined} />}
    {view === 'contacts' && <ContactsPanel connectionId={connection?.id ?? null} contactId={contact} page={page} query={q} filter={filter} segment={typeof segment === 'string' ? segment : undefined} />}
    {view === 'flows' && <>{!flow && category === undefined && <FlowSectionNav section={section}/>}
      {isFollowerSetup ? <FollowerSetup connection={connection} configured={unifiedConfigured} now={now} isOwner={isOwner} needsReauthorization={needsFollowerReauthorization}/> : !flow && category === undefined && section === 'basics' ? <FlowStarters connectionId={connection?.id ?? null}/> : !flow && category === undefined && section === 'sequences' ? <FlowSequences connectionId={connection?.id ?? null}/> : <FlowPanel connectionId={connection?.id ?? null} workspaceId={context.workspaceId} canManage={canManage} isOwner={isOwner} sort={typeof sort === 'string' ? sort : undefined} direction={typeof direction === 'string' ? direction : undefined} layout={typeof layout === 'string' ? layout : undefined} flowId={typeof flow === 'string' ? flow : undefined} duplicateId={typeof duplicate === 'string' ? duplicate : undefined} query={typeof q === 'string' ? q : undefined} template={typeof template === 'string' ? template : undefined} category={typeof category === 'string' ? category : undefined} advanced={typeof advanced === 'string' ? advanced : undefined} folder={typeof folder === 'string' ? folder : undefined} state={typeof state === 'string' ? state : undefined} trigger={typeof trigger === 'string' ? trigger : undefined} />}</>}
    {view === 'knowledge' && connectedScope && <KnowledgePanel scope={connectedScope} entries={knowledgeEntries} enabled={Boolean(connection?.flowAiSettings?.enabled)} configured={Boolean(process.env.OPENAI_API_KEY)} />}
    {view === 'catalog' && connectedScope && <CatalogPanel scope={connectedScope} products={products} />}
    {view === 'analytics' && connection && <FlowAnalytics now={now} connectionId={connection.id} authorizedAt={connection.authorizedAt} period={period} canExport={['OWNER', 'ADMIN'].includes(context.role)} />}
    {view === 'integrations' && <IntegrationsPanel canExport={['OWNER','ADMIN'].includes(context.role)} connected={Boolean(connection)} />}
    {needsConnection && <section className={card}><h2 className="font-semibold text-white">Conectá una cuenta de Instagram</h2><p className="text-sm text-slate-400">{isOwner ? 'Completá la configuración de la cuenta para continuar.' : 'Pedile al propietario que conecte Instagram.'}</p>{isOwner && <Link href={dashboardHref('settings')} className={primaryButton}>Configurar Instagram</Link>}</section>}
    {view === 'review' && review && <ReviewSettings connection={connection} configured={configured} now={now} attempt={attempt} />}
  </DashboardShell>;
}
