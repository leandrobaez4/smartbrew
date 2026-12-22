import { portalDb, requireAdmin } from '@/lib/portal';
import { hasAutomationScopes, instagramLoginConfig } from '@/lib/instagram-login';
import { instagramClientPortalOrigin } from '@/lib/instagram-portal-origin';
import { getSmartBrewInstagramStatus } from '@/lib/smartbrew-instagram-credential';
import InviteForm from './invite-form';
import MetaReviewForm from './meta-review-form';
import { revokeMember } from './actions';
import { connectSmartBrewInstagram } from './smartbrew-actions';
export const dynamic = 'force-dynamic';

const smartBrewMessages: Record<string, string> = {
  connected: 'Cuenta de SmartBrew autorizada. El token se renovará automáticamente antes de su vencimiento.',
  denied: 'No se autorizó Instagram. Podés volver a intentarlo.',
  invalid_state: 'La solicitud de autorización venció o no pertenece a esta sesión. Iniciá una nueva conexión.',
  wrong_account: 'Seleccioná la cuenta de Instagram configurada para SmartBrew.',
  configuration: 'No se pudo iniciar la autorización. Revisá la configuración de Instagram en Vercel.',
  permissions: 'Instagram debe conceder permisos de perfil, mensajes, comentarios y publicación. Autorizá nuevamente todos los permisos.',
  revoked: 'Instagram revocó la autorización. Iniciá una nueva conexión.',
  failed: 'No pudimos completar la autorización. Volvé a intentarlo.',
};

const smartBrewStatuses = {
  legacy: 'Token de Vercel · requiere autorización para habilitar la renovación automática',
  unconfigured: 'Sin credenciales',
  active: 'Renovación automática habilitada',
  expiring: 'Renovación pendiente',
  expired: 'Vencido · volver a autorizar',
  revoked: 'Revocado · volver a autorizar',
};

export default async function InstagramAdmin({ searchParams }: { searchParams: Promise<{ smartbrew?: string }> }) {
  await requireAdmin('/admin/instagram');
  const [members, smartBrewStatus, { smartbrew }] = await Promise.all([
    portalDb.portalMember.findMany({ select: { id: true, email: true, disabled: true, reviewExpiresAt: true, inviteExpiresAt: true, createdAt: true, connection: { select: { username: true, instagramId: true, expiresAt: true, updatedAt: true, grantedScopes: true, webhookSubscribed: true, automationEnabled: true, _count: { select: { rules: true } } } } }, orderBy: { createdAt: 'desc' } }),
    getSmartBrewInstagramStatus(),
    searchParams,
  ]);
  let smartBrewConfigured = Boolean(/^\d+$/.test(process.env.INSTAGRAM_ACCOUNT_ID || ''));
  try { instagramLoginConfig(); } catch { smartBrewConfigured = false; }
  const clientPortalOrigin = instagramClientPortalOrigin();
  const connected = members.filter(m => m.connection);
  const date = (value: Date) => new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Argentina/Buenos_Aires' }).format(value);
  return <section className="max-w-6xl space-y-6">
    <h1 className="text-2xl font-bold">Accesos a Instagram</h1>
    <section className="border rounded-lg p-4 space-y-3" aria-labelledby="smartbrew-instagram-heading">
      <h2 id="smartbrew-instagram-heading" className="text-xl font-semibold">Cuenta propia de SmartBrew</h2>
      <p className="text-sm">Autorizá la cuenta que publica productos y responde mensajes desde SmartBrew. La renovación se ejecuta diariamente cuando faltan 14 días para el vencimiento.</p>
      {smartbrew && Object.hasOwn(smartBrewMessages, smartbrew) && <p role="status" className="text-sm font-semibold">{smartBrewMessages[smartbrew]}</p>}
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="font-semibold">Estado</dt><dd>{smartBrewStatuses[smartBrewStatus.status]}</dd></div>
        {smartBrewStatus.expiresAt && <div><dt className="font-semibold">Vencimiento</dt><dd>{date(smartBrewStatus.expiresAt)}</dd></div>}
        {smartBrewStatus.lastRefreshAt && <div><dt className="font-semibold">Última renovación</dt><dd>{date(smartBrewStatus.lastRefreshAt)}</dd></div>}
      </dl>
      {smartBrewStatus.lastRefreshError && <p role="alert" className="text-sm">La última renovación falló. SmartBrew reintentará mientras la autorización siga vigente.</p>}
      {!smartBrewConfigured && <p role="alert" className="text-sm">Falta completar la configuración de Instagram Login en el servidor.</p>}
      <form action={connectSmartBrewInstagram}>
        <button type="submit" disabled={!smartBrewConfigured} className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-slate-700 px-4 py-2 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50">
          {smartBrewStatus.status === 'legacy' || smartBrewStatus.status === 'unconfigured' ? 'Conectar Instagram de SmartBrew' : 'Volver a autorizar Instagram de SmartBrew'}
        </button>
      </form>
    </section>
    <p>Accesos de clientes a SmartBrew Flow. Cada cliente puede registrarse y configurar las respuestas de su propia cuenta profesional de Instagram. También podés enviar una invitación desde acá.</p>
    <a className="underline" href={`${clientPortalOrigin}/portal/login`}>Abrir SmartBrew Flow</a>
    <InviteForm portalOrigin={clientPortalOrigin} />
    <MetaReviewForm />
    <h2 className="text-xl font-semibold">Cuentas de Instagram conectadas ({connected.length})</h2>
    <p className="text-sm">Conexiones guardadas en el portal. El vencimiento no verifica si Meta revocó el permiso.</p>
    {connected.length === 0 ? <p>Todavía no hay cuentas conectadas mediante el portal.</p> : <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead><tr>{['Usuario del portal', 'Instagram', 'ID de Instagram', 'Estado del token', 'Permisos', 'Recepción', 'Automatización', 'Reglas', 'Última actualización', 'Vencimiento'].map(label => <th key={label} className="p-3 border-b">{label}</th>)}</tr></thead>
      <tbody>{connected.map(m => <tr key={m.id}>
        <td className="p-3 border-b">{m.email}</td><td className="p-3 border-b">@{m.connection!.username}</td><td className="p-3 border-b">{m.connection!.instagramId}</td>
        <td className="p-3 border-b">{m.connection!.expiresAt <= new Date() ? 'Vencido: reconectar' : 'No vencido'}</td>
        <td className="p-3 border-b">{hasAutomationScopes(m.connection!.grantedScopes) ? 'Completos' : 'Pendientes'}</td>
        <td className="p-3 border-b">{m.connection!.webhookSubscribed && hasAutomationScopes(m.connection!.grantedScopes) && m.connection!.expiresAt > new Date() ? 'Habilitada' : 'Pendiente'}</td>
        <td className="p-3 border-b">{!m.disabled && (!m.reviewExpiresAt || m.reviewExpiresAt > new Date()) && m.connection!.automationEnabled && m.connection!.webhookSubscribed && hasAutomationScopes(m.connection!.grantedScopes) && m.connection!.expiresAt > new Date() ? 'Activa' : 'Pausada'}</td>
        <td className="p-3 border-b">{m.connection!._count.rules}</td>
        <td className="p-3 border-b">{date(m.connection!.updatedAt)}</td><td className="p-3 border-b">{date(m.connection!.expiresAt)}</td>
      </tr>)}</tbody></table></div>}
    <h2 className="text-xl font-semibold">Todos los accesos ({members.length})</h2>
    {members.length === 0 && <p>Todavía no hay usuarios registrados.</p>}
    {members.map(m => <div key={m.id} className="border rounded p-4 flex flex-wrap justify-between gap-3"><span>{m.reviewExpiresAt ? `Revisión Meta · ${m.id} · Vence ${date(m.reviewExpiresAt)}` : m.email} · {m.disabled ? 'Revocado' : m.reviewExpiresAt && m.reviewExpiresAt <= new Date() ? 'Vencido' : 'Habilitado'}</span>
      {!m.disabled && <form action={revokeMember}><input type="hidden" name="memberId" value={m.id} /><button type="submit" className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-red-700 bg-red-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:border-red-800 hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700">Revocar acceso y eliminar conexión, reglas e historial</button></form>}
    </div>)}
  </section>;
}
