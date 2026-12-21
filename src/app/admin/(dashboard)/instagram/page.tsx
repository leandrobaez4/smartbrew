import { portalDb, requireAdmin } from '@/lib/portal';
import { hasAutomationScopes } from '@/lib/instagram-login';
import InviteForm from './invite-form';
import MetaReviewForm from './meta-review-form';
import { revokeMember } from './actions';
export const dynamic = 'force-dynamic';
export default async function InstagramAdmin() {
  await requireAdmin();
  const members = await portalDb.portalMember.findMany({ select: { id: true, email: true, disabled: true, reviewExpiresAt: true, inviteExpiresAt: true, createdAt: true, connection: { select: { username: true, instagramId: true, expiresAt: true, updatedAt: true, grantedScopes: true, webhookSubscribed: true, automationEnabled: true, _count: { select: { rules: true } } } } }, orderBy: { createdAt: 'desc' } });
  const connected = members.filter(m => m.connection);
  const date = (value: Date) => new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Argentina/Buenos_Aires' }).format(value);
  return <section className="max-w-6xl space-y-6">
    <h1 className="text-2xl font-bold">Accesos a Instagram</h1>
    <p>Invitaciones al portal de automatizaciones de Instagram. Cada cliente configura las respuestas de su propia cuenta profesional.</p>
    <a className="underline" href="/portal/login">Abrir portal de invitados</a>
    <InviteForm />
    <MetaReviewForm />
    <h2 className="text-xl font-semibold">Cuentas de Instagram conectadas ({connected.length})</h2>
    <p className="text-sm">Conexiones guardadas en el portal. El vencimiento no verifica si Meta revocó el permiso. No incluye la cuenta del bot configurada por variables de entorno.</p>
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
    {members.length === 0 && <p>No hay usuarios invitados.</p>}
    {members.map(m => <div key={m.id} className="border rounded p-4 flex flex-wrap justify-between gap-3"><span>{m.reviewExpiresAt ? `Revisión Meta · ${m.id} · Vence ${date(m.reviewExpiresAt)}` : m.email} · {m.disabled ? 'Revocado' : m.reviewExpiresAt && m.reviewExpiresAt <= new Date() ? 'Vencido' : 'Habilitado'}</span>
      {!m.disabled && <form action={revokeMember}><input type="hidden" name="memberId" value={m.id} /><button type="submit" className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-red-700 bg-red-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:border-red-800 hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700">Revocar acceso y eliminar conexión, reglas e historial</button></form>}
    </div>)}
  </section>;
}
