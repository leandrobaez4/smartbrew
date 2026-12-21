import { portalDb, requirePortal } from '@/lib/portal';
import { instagramLoginConfig, INSTAGRAM_AUTOMATION_SCOPES, INSTAGRAM_PUBLISH_SCOPE } from '@/lib/instagram-login';
import { connectInstagram, connectInstagramReviewPublishing, logoutPortal, refreshProfile } from './actions';
import DisconnectForm from './disconnect-form';
import ReviewPublishForm from './review-publish-form';
import AutomationPanel, { card, displayDate, secondaryButton } from './automation-panel';
export const dynamic = 'force-dynamic';
const messages: Record<string, string> = {
  connected: 'Cuenta conectada. Perfil obtenido de la API de Instagram. Comprobá los permisos y habilitá la recepción para comenzar.',
  refreshed: 'Información actualizada desde Instagram.',
  disconnected: 'Conexión, token, reglas e historial eliminados del portal. Para retirar también la autorización en Instagram, seguí los pasos indicados más abajo.',
  configuration: 'El administrador debe completar la configuración de Instagram Login.',
  denied: 'No autorizaste la conexión. Podés intentarlo de nuevo.',
  failed: 'No se pudo conectar. Revisá los permisos, la configuración de Meta o si la cuenta ya está vinculada a otro acceso.',
  invalid_state: 'La autorización venció o no corresponde a esta sesión. Iniciá la conexión nuevamente.',
  reserved: 'Esta cuenta está reservada para la automatización de SmartBrew. Usá otra cuenta profesional.',
  revoked: 'Instagram revocó o eliminó esta autorización mientras se completaba la conexión. Iniciá una autorización nueva si querés volver a conectar la cuenta.',
  reconnect: 'No pudimos actualizar el perfil. Volvé a autorizar la cuenta.',
  authorization_changed: 'Confirmá la nueva autorización para la cuenta actual antes de continuar.',
};
const scopeLabels: Record<string, string> = {
  instagram_business_basic: 'Perfil profesional', instagram_business_manage_messages: 'Mensajes directos', instagram_business_manage_comments: 'Comentarios',
};
export default async function InstagramPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const session = await requirePortal();
  const review = Boolean(session.member.reviewExpiresAt);
  const now = new Date();
  const [attempt, connection] = await Promise.all([
    review ? portalDb.reviewPublication.findUnique({ where: { memberId: session.memberId } }) : null,
    portalDb.instagramConnection.findUnique({ where: { memberId: session.memberId }, select: {
      id: true, username: true, instagramId: true, expiresAt: true, authorizedAt: true, updatedAt: true, grantedScopes: true,
      webhookSubscribed: true, automationEnabled: true,
      rules: { select: { id: true, kind: true, keyword: true, responseText: true, publicReplyText: true, enabled: true, updatedAt: true }, orderBy: { createdAt: 'asc' } },
      events: { where: { createdAt: { gte: new Date(now.getTime() - 30 * 86400_000) } }, orderBy: { createdAt: 'desc' }, take: 50, select: {
        id: true, kind: true, text: true, senderId: true, mediaId: true, status: true, responseText: true, occurredAt: true, messageId: true, publicReplyStatus: true, authorizationAt: true,
      } },
    } }),
  ]);
  const { status } = await searchParams;
  let configured = true;
  try { instagramLoginConfig(); } catch { configured = false; }
  const button = 'inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg bg-cyan-700 px-4 py-2 font-semibold text-white hover:bg-cyan-600 focus-visible:outline-2 focus-visible:outline-cyan-400 disabled:cursor-not-allowed disabled:opacity-50';
  return <><header className="space-y-2"><p className="text-sm text-cyan-400">{session.member.reviewExpiresAt ? `Cuenta de revisión de Meta · Vence ${displayDate(session.member.reviewExpiresAt)}` : session.member.email}</p><h1 className="text-3xl font-bold tracking-tight">Automatizaciones de Instagram</h1><p className="text-slate-300">Conectá tu cuenta profesional, configurá respuestas a mensajes directos y comentarios y consultá los resultados.</p></header>
    {status && messages[status] && <p role="status" className="rounded border border-cyan-700 p-4">{messages[status]}</p>}
    {!configured && <p role="alert">Conexión no disponible: falta configuración del servidor.</p>}
    <section className={card} aria-labelledby="account-heading">
      <div className="space-y-1"><h2 id="account-heading" className="text-lg font-semibold">Cuenta profesional</h2>{connection ? <p className="text-2xl font-bold break-all">@{connection.username}</p> : <p className="text-slate-400">Todavía no conectaste Instagram.</p>}</div>
      {connection && <>
        <dl className="grid grid-cols-1 gap-2 rounded-lg bg-slate-950 p-3 text-sm sm:grid-cols-2"><div><dt className="text-slate-400">ID de Instagram</dt><dd className="break-all">{connection.instagramId}</dd></div><div><dt className="text-slate-400">Autorización válida hasta</dt><dd>{displayDate(connection.expiresAt)}</dd></div></dl>
        {connection.expiresAt <= now && <p role="alert" className="text-amber-300">La autorización venció. Volvé a conectar Instagram.</p>}
        <ul className="space-y-1 text-sm">{INSTAGRAM_AUTOMATION_SCOPES.map(scope => <li key={scope} className="flex justify-between gap-2"><span>{scopeLabels[scope]}</span><span className={connection.grantedScopes.includes(scope) ? 'text-emerald-300' : 'text-amber-300'}>{connection.grantedScopes.includes(scope) ? 'Autorizado' : 'Pendiente'}</span></li>)}</ul>
      </>}
      <form action={connectInstagram} className="space-y-3">{connection && <><input type="hidden" name="connectionId" value={connection.id} /><input type="hidden" name="version" value={connection.updatedAt.toISOString()} /><label className="flex items-start gap-2 text-sm"><input type="checkbox" name="confirm" value="yes" required disabled={!configured} className="mt-1" />Confirmo volver a autorizar Instagram y pausar las automatizaciones. Seleccionar otra cuenta elimina las reglas y el historial anteriores.</label></>}<button disabled={!configured} className={button}>{connection ? 'Volver a autorizar Instagram para automatizaciones' : 'Conectar Instagram'}</button></form>
      {connection && <>
        <div className="flex flex-wrap gap-3"><form action={refreshProfile}><button className={secondaryButton}>Actualizar perfil</button></form><DisconnectForm key={`${connection.id}:${connection.updatedAt.toISOString()}`} connectionId={connection.id} username={connection.username} version={connection.updatedAt.toISOString()} /></div>
      </>}
      <p className="text-xs text-slate-400">Ingresá tu contraseña únicamente en Instagram. La autorización se guarda cifrada en SmartBrew.</p>
    </section>
    {connection && <AutomationPanel key={`${connection.id}:${connection.authorizedAt.toISOString()}`} connection={connection} now={now} />}
    {review && <section className={card} aria-labelledby="publication-heading"><h2 id="publication-heading" className="text-xl font-semibold">Prueba de publicación para Meta</h2><p className="text-sm text-slate-300">Esta prueba requiere su propia autorización y publica una foto de revisión.</p><form action={connectInstagramReviewPublishing} className="space-y-3">{connection && <><input type="hidden" name="connectionId" value={connection.id} /><input type="hidden" name="version" value={connection.updatedAt.toISOString()} /><label className="flex items-start gap-2 text-sm"><input type="checkbox" name="confirm" value="yes" required disabled={!configured} className="mt-1" />Confirmo cambiar la autorización y pausar las automatizaciones. Seleccionar otra cuenta elimina las reglas y el historial anteriores.</label></>}<button disabled={!configured} className={secondaryButton}>Autorizar publicación de prueba</button></form></section>}
    {review && connection && connection.grantedScopes.includes(INSTAGRAM_PUBLISH_SCOPE) && <ReviewPublishForm key={`${connection.id}:${connection.updatedAt.toISOString()}`} connectionId={connection.id} version={connection.updatedAt.toISOString()} username={connection.username} blocked={Boolean(attempt) || connection.expiresAt <= now} />}
    {attempt && <section className="rounded border p-4 space-y-2"><h2>Resultado de la prueba de publicación</h2><p>Estado: {attempt.status}</p><p>Cuenta de Instagram: {attempt.instagramId}</p>{attempt.mediaId && <p>ID publicado: {attempt.mediaId}</p>}<p>{attempt.message || 'Intento en curso o pendiente de revisión. No vuelvas a enviarlo.'}</p></section>}
    <details className={card} aria-labelledby="instagram-remove-access">
      <summary id="instagram-remove-access" className="cursor-pointer font-semibold">Cómo quitar también la autorización desde Instagram</summary>
      <p>Desconectar en SmartBrew elimina la conexión, las reglas y la actividad guardada en el portal. Para retirar además el permiso que Instagram conserva para Afiliados-IG:</p>
      <ol className="list-decimal pl-5 space-y-2">
        <li>Abrí Instagram y seleccioná el perfil de la cuenta que querés desconectar.</li>
        <li>Desde tu perfil, abrí el menú ☰ y buscá Configuración y actividad. En una computadora, entrá en Más → Configuración.</li>
        <li>Entrá en Permisos del sitio web → Apps y sitios web.</li>
        <li>En Activas, buscá Afiliados-IG, seleccioná Eliminar y confirmá.</li>
      </ol>
      <p className="text-slate-400">Los nombres de los menús pueden variar según la versión de Instagram. Esto no elimina tu cuenta de Instagram ni tu usuario de SmartBrew. Para volver a usar la conexión, tendrás que autorizarla nuevamente.</p>
      <a href="https://help.instagram.com/1144624522593085" target="_blank" rel="noopener noreferrer" className="inline-block underline text-cyan-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400">Ver ayuda de Instagram (abre en otra pestaña)</a>
    </details>
    <form action={logoutPortal}><button className="underline">Cerrar sesión</button></form></>;
}
