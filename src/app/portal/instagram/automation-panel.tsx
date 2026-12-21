import type { InstagramAutomationEvent, InstagramAutomationRule, InstagramConnection } from '@prisma/client';
import { hasAutomationScopes } from '@/lib/instagram-login';
import { instagramMessagingWindowOpen } from '@/lib/instagram-automation-events';
import { instagramAutomationQueueReady } from '@/lib/queue/instagram-automation';
import { AutomationToggle, ManualReplyForm, RefreshActivity, RemoveRule, RuleEditor, SubscriptionForm } from './automation-forms';

export const card = 'rounded-2xl border border-slate-700 bg-slate-900/60 p-5 space-y-4';
export const secondaryButton = 'inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-slate-600 px-4 py-2 text-sm font-medium hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-cyan-400 disabled:cursor-not-allowed disabled:opacity-50';
export const displayDate = (value: Date) => value.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

type Rule = Pick<InstagramAutomationRule, 'id' | 'kind' | 'keyword' | 'responseText' | 'publicReplyText' | 'enabled' | 'updatedAt'>;
type Event = Pick<InstagramAutomationEvent, 'id' | 'kind' | 'text' | 'senderId' | 'mediaId' | 'status' | 'responseText' | 'occurredAt' | 'messageId' | 'publicReplyStatus' | 'authorizationAt'>;
type Connection = Pick<InstagramConnection, 'id' | 'username' | 'expiresAt' | 'authorizedAt' | 'updatedAt' | 'grantedScopes' | 'webhookSubscribed' | 'automationEnabled'> & { rules: Rule[]; events: Event[] };
const activityLabels: Record<string, string> = {
  QUEUED: 'En cola', RECEIVED: 'Recibido · pendiente de respuesta', PROCESSING: 'Procesando', SENT: 'Respuesta aceptada por Meta',
  FAILED: 'Envío rechazado', UNCERTAIN: 'Resultado por verificar en Instagram', SKIPPED: 'Sin respuesta automática', DELETED: 'Mensaje anulado',
};
const publicReplyLabels: Record<string, string> = { PENDING: 'Pendiente', SENT: 'Aceptada por Meta', FAILED: 'Rechazada', UNCERTAIN: 'Resultado sin confirmar', SKIPPED: 'Omitida' };

export default function AutomationPanel({ connection, now }: { connection: Connection; now: Date }) {
  const authorized = connection.expiresAt > now && hasAutomationScopes(connection.grantedScopes);
  const queueReady = Boolean(instagramAutomationQueueReady() && (process.env.INSTAGRAM_WEBHOOK_APP_SECRET || process.env.INSTAGRAM_OAUTH_CLIENT_SECRET) && process.env.INSTAGRAM_WEBHOOK_VERIFY_TOKEN);
  const ready = authorized && connection.webhookSubscribed && queueReady;
  const ref = { id: connection.id, username: connection.username, version: connection.updatedAt.toISOString() };
  const enabledRules = connection.rules.filter(rule => rule.enabled).length;
  return <>
    <section className={card} aria-labelledby="automation-heading">
      <div className="flex flex-wrap justify-between items-center gap-3"><h2 id="automation-heading" className="text-xl font-semibold">Recepción y automatización</h2><p className={`rounded-full border px-3 py-1 text-sm ${ready && connection.automationEnabled ? 'border-emerald-700 bg-emerald-950 text-emerald-300' : 'border-slate-600 text-slate-300'}`}>{ready && connection.automationEnabled ? 'Activa' : 'Pausada'}</p></div>
      <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-950 p-3 text-sm"><span>Recepción de mensajes y comentarios</span><span className={ready ? 'text-emerald-300' : 'text-slate-300'}>{ready ? 'Habilitada' : 'Pendiente'}</span></div>
      {!authorized && <p className="text-sm text-amber-300">Autorizá los tres permisos de perfil, mensajes y comentarios para empezar.</p>}
      {authorized && !queueReady && <p role="alert" className="text-sm text-amber-300">El administrador debe configurar la recepción de eventos y la cola de mensajes.</p>}
      {authorized && queueReady && !connection.webhookSubscribed && <SubscriptionForm connection={ref} />}
      {ready && <p className="text-sm text-slate-300">Podés revisar los mensajes entrantes y responder manualmente. Las respuestas automáticas se limitan a las reglas activas.</p>}
      <AutomationToggle key={`${connection.id}:${ref.version}`} connection={ref} enabled={connection.automationEnabled} canEnable={ready && enabledRules > 0} />
      {ready && !enabledRules && !connection.automationEnabled && <p className="text-sm text-slate-400">Habilitá al menos una regla para activar las respuestas automáticas.</p>}
    </section>

    <section className={card} aria-labelledby="rules-heading">
      <h2 id="rules-heading" className="text-xl font-semibold">Reglas de respuesta</h2>
      <p className="text-sm text-slate-300">SmartBrew reconoce las palabras clave y sus variantes habituales, como «Info por favor» para una regla de «info». Prioriza las coincidencias exactas y evita responder a menciones incidentales. Los comentarios pueden recibir también una respuesta pública opcional.</p>
      {connection.rules.length === 0 && <p className="rounded-lg bg-slate-950 p-3 text-sm text-slate-400">Todavía no creaste reglas.</p>}
      {connection.rules.map(rule => {
        const ruleProps = { ...rule, version: rule.updatedAt.toISOString() };
        return <details key={`${rule.id}:${ruleProps.version}`} className="rounded-xl border border-slate-700 p-3"><summary className="cursor-pointer text-sm font-semibold"><span className="break-all">{rule.kind === 'DM' ? 'Mensaje directo' : 'Comentario'} · «{rule.keyword}»</span> <span className={rule.enabled ? 'text-emerald-300' : 'text-slate-400'}>({rule.enabled ? 'habilitada' : 'pausada'})</span></summary><div className="mt-4 space-y-3"><RuleEditor connection={ref} rule={ruleProps} disabled={!ready} automationEnabled={connection.automationEnabled} /><RemoveRule connection={ref} rule={ruleProps} /></div></details>;
      })}
      <div className="border-t border-slate-700 pt-4 space-y-3"><h3 className="font-semibold">Nueva regla</h3><RuleEditor key={connection.rules.length} connection={ref} disabled={!ready || connection.rules.length >= 30} automationEnabled={connection.automationEnabled} /></div>
      {!ready && <p className="text-sm text-slate-400">Conectá la recepción de mensajes y comentarios para crear o editar reglas.</p>}
    </section>

    <section className={card} aria-labelledby="activity-heading">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="activity-heading" className="text-xl font-semibold">Actividad</h2><RefreshActivity /></div>
      <p className="text-sm text-slate-300">Últimas 50 interacciones en los últimos 30 días para @{connection.username}. Cuando Meta acepta un envío, su identificador aparece aquí. Podés verificar el mensaje en Instagram.</p>
      {connection.events.length === 0 && <p className="rounded-lg bg-slate-950 p-3 text-sm text-slate-400">Aún no hay actividad. Enviá un DM o comentá una publicación de @{connection.username} desde otra cuenta para probar tus reglas.</p>}
      {connection.events.map(event => <article key={`${event.id}:${event.status}`} className="space-y-3 rounded-xl border border-slate-700 bg-slate-950 p-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{event.kind === 'DM' ? 'Mensaje directo' : 'Comentario'}</h3><time dateTime={event.occurredAt.toISOString()} className="text-xs text-slate-400">{displayDate(event.occurredAt)}</time></div>
        <p className={event.status === 'SENT' ? 'text-emerald-300 font-medium' : event.status === 'FAILED' || event.status === 'UNCERTAIN' ? 'text-amber-300 font-medium' : 'text-slate-300 font-medium'}>{activityLabels[event.status] || 'Estado pendiente de revisión'}</p>
        {event.status !== 'DELETED' && <div className="space-y-3">
          <div className="text-xs text-slate-400">{event.senderId && <p>Remitente de Instagram: •••{event.senderId.slice(-6)}</p>}{event.mediaId && <p>Publicación: {event.mediaId}</p>}</div>
          <div><p className="text-xs text-slate-400">Recibido</p><p className="mt-1 whitespace-pre-wrap break-words">{event.text || 'Interacción sin texto disponible.'}</p></div>
          {event.responseText && <div className="border-l-2 border-cyan-700 pl-3"><p className="text-xs text-slate-400">Respuesta privada</p><p className="mt-1 whitespace-pre-wrap break-words">{event.responseText}</p></div>}
          {event.messageId && <p className="text-xs text-slate-400 break-all">ID devuelto por Meta: {event.messageId}</p>}
          {event.publicReplyStatus && <p className="text-xs text-slate-400">Respuesta pública: {publicReplyLabels[event.publicReplyStatus] || 'Pendiente de revisión'}</p>}
          {ready && event.kind === 'DM' && event.senderId && event.status === 'RECEIVED' && event.authorizationAt.getTime() === connection.authorizedAt.getTime() && instagramMessagingWindowOpen('DM', event.occurredAt, now) && <ManualReplyForm connection={ref} eventId={event.id} />}
        </div>}
      </article>)}
      <p className="text-xs text-slate-400">Respondé manualmente desde Instagram cuando necesites continuar la conversación. SmartBrew solo permite responder a la interacción iniciada por la persona dentro del plazo aplicable de Meta.</p>
    </section>
  </>;
}
