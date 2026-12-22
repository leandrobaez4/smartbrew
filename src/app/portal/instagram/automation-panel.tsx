import type { InstagramAutomationEvent, InstagramAutomationRule, InstagramConnection } from '@prisma/client';
import Link from 'next/link';
import { ArrowUpRight, Check, ChevronDown, CircleAlert, Inbox, MessageCircle, MessageSquareText, Plus, Workflow } from 'lucide-react';
import { hasAutomationScopes } from '@/lib/instagram-login';
import { instagramMessagingWindowOpen } from '@/lib/instagram-automation-events';
import { instagramAutomationQueueReady } from '@/lib/queue/instagram-automation';
import { AutomationToggle, ManualReplyForm, RefreshActivity, RemoveRule, RuleEditor, SubscriptionForm } from './automation-forms';
import { dashboardHref } from './dashboard-shell';

export const card = 'min-w-0 rounded-2xl border border-white/8 bg-[#171925] p-5 space-y-4 sm:p-6';
export const primaryButton = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-400 focus-visible:outline-2 focus-visible:outline-indigo-400 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50';
export const secondaryButton = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/3 px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:bg-white/8 focus-visible:outline-2 focus-visible:outline-indigo-400 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50';
export const displayDate = (value: Date) => value.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

export type Rule = Pick<InstagramAutomationRule, 'id' | 'kind' | 'keyword' | 'responseText' | 'publicReplyText' | 'enabled' | 'updatedAt'>;
export type Event = Pick<InstagramAutomationEvent, 'id' | 'kind' | 'text' | 'senderId' | 'mediaId' | 'status' | 'responseText' | 'occurredAt' | 'messageId' | 'publicReplyStatus' | 'authorizationAt'>;
export type Connection = Pick<InstagramConnection, 'id' | 'username' | 'instagramId' | 'expiresAt' | 'loginType' | 'clientBusinessId' | 'authorizedAt' | 'updatedAt' | 'grantedScopes' | 'webhookSubscribed' | 'automationEnabled'> & { rules: Rule[]; events: Event[]; flowAutomations?: { id: string }[] };
export const activityLabels: Record<string, string> = {
  QUEUED: 'En cola', RECEIVED: 'Pendiente de respuesta', PROCESSING: 'Procesando', SENT: 'Aceptada por Meta',
  FAILED: 'Envío rechazado', UNCERTAIN: 'Resultado por verificar', SKIPPED: 'Sin respuesta automática', DELETED: 'Mensaje anulado',
};
const publicReplyLabels: Record<string, string> = { PENDING: 'Pendiente', SENT: 'Aceptada por Meta', FAILED: 'Rechazada', UNCERTAIN: 'Resultado sin confirmar', SKIPPED: 'Omitida' };

export function automationReadiness(connection: Connection, now: Date) {
  const authorized = connection.expiresAt > now && hasAutomationScopes(connection.grantedScopes, connection.loginType);
  const queueReady = Boolean(instagramAutomationQueueReady() && (connection.loginType === 'UNIFIED' ? process.env.INSTAGRAM_UNIFIED_APP_SECRET : process.env.INSTAGRAM_WEBHOOK_APP_SECRET || process.env.INSTAGRAM_OAUTH_CLIENT_SECRET) && (connection.loginType === 'UNIFIED' ? process.env.INSTAGRAM_UNIFIED_WEBHOOK_VERIFY_TOKEN : process.env.INSTAGRAM_WEBHOOK_VERIFY_TOKEN));
  const ready = authorized && connection.webhookSubscribed && queueReady;
  const enabledRules = connection.rules.filter(rule => rule.enabled).length;
  const enabledFlows = connection.flowAutomations?.length ?? 0;
  const hasAutomation = enabledRules + enabledFlows > 0;
  return { authorized, queueReady, ready, enabledRules, enabledFlows, hasAutomation, active: ready && connection.automationEnabled && hasAutomation };
}

export function StatusPill({ status }: { status: string }) {
  const color = status === 'SENT' ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-300' : ['FAILED', 'UNCERTAIN', 'RECEIVED'].includes(status) ? 'border-amber-500/20 bg-amber-500/10 text-amber-200' : ['QUEUED', 'PROCESSING'].includes(status) ? 'border-indigo-500/20 bg-indigo-500/10 text-indigo-200' : 'border-white/10 bg-white/5 text-slate-400';
  return <span className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${color}`}><span className="size-1.5 shrink-0 rounded-full bg-current" />{activityLabels[status] || 'Pendiente de revisión'}</span>;
}

export function EmptyActivity({ username }: { username?: string }) {
  return <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-white/12 bg-[#121420] px-5 py-10 text-center">
    <span className="grid size-12 place-items-center rounded-2xl bg-indigo-500/10 text-indigo-300"><Inbox className="size-6" /></span>
    <h3 className="font-semibold text-white">Todavía no hay interacciones</h3>
    <p className="max-w-sm text-sm leading-relaxed text-slate-400">{username ? `Enviá un mensaje directo o comentá una publicación de @${username} desde otra cuenta para probar tus reglas.` : 'Conectá Instagram para recibir mensajes directos y comentarios.'}</p>
    {!username && <Link href={dashboardHref('settings')} className={secondaryButton}>Conectar Instagram</Link>}
  </div>;
}

export function EventIcon({ kind }: { kind: string }) {
  const Icon = kind === 'DM' ? MessageCircle : MessageSquareText;
  return <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${kind === 'DM' ? 'bg-indigo-500/12 text-indigo-300' : 'bg-fuchsia-500/10 text-fuchsia-300'}`}><Icon className="size-5" /></span>;
}

export function AutomationControl({ connection, now }: { connection: Connection; now: Date }) {
  const { authorized, queueReady, ready, hasAutomation, active } = automationReadiness(connection, now);
  const ref = { id: connection.id, username: connection.username, version: connection.updatedAt.toISOString() };
  return <section className={card} aria-labelledby="automation-heading">
    <div className="flex flex-wrap items-start justify-between gap-4"><div className="flex items-center gap-3"><span className="grid size-12 place-items-center rounded-xl bg-indigo-500/10 text-indigo-300"><Workflow className="size-6" /></span><div><h2 id="automation-heading" className="text-lg font-semibold text-white">Respuestas automáticas</h2><p className="mt-1 text-sm text-slate-400">Controlá el envío de tus reglas activas.</p></div></div><span className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${active ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-300' : 'border-white/10 bg-white/5 text-slate-400'}`}>{active ? 'Activas' : 'Pausadas'}</span></div>
    <div className="flex items-center justify-between gap-3 rounded-xl border border-white/6 bg-[#121420] p-4 text-sm"><div className="flex items-center gap-2.5 text-slate-200">{ready ? <Check className="size-5 text-emerald-400" /> : <CircleAlert className="size-5 text-amber-300" />}Recepción de mensajes y comentarios</div><span className={ready ? 'text-emerald-300' : 'text-amber-200'}>{ready ? 'Habilitada' : 'Pendiente'}</span></div>
    {!authorized && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/15 bg-amber-400/5 p-4 text-sm text-amber-200"><p>Autorizá los tres permisos de perfil, mensajes y comentarios para empezar.</p><Link href={dashboardHref('settings')} className={secondaryButton}>Revisar cuenta <ArrowUpRight className="size-4" /></Link></div>}
    {authorized && !queueReady && <p role="alert" className="rounded-xl border border-amber-400/15 bg-amber-400/5 p-4 text-sm text-amber-200">El administrador debe configurar la recepción de eventos y la cola de mensajes.</p>}
    {authorized && queueReady && !connection.webhookSubscribed && <SubscriptionForm connection={ref} />}
    {ready && <p className="text-sm leading-relaxed text-slate-400">Podés revisar los mensajes entrantes y responder manualmente. Las respuestas automáticas usan las reglas y los flujos publicados.</p>}
    <AutomationToggle key={`${connection.id}:${ref.version}`} connection={ref} enabled={connection.automationEnabled} canEnable={ready && hasAutomation} />
    {ready && !hasAutomation && !connection.automationEnabled && <p className="text-sm text-slate-400">Habilitá una regla o publicá un flujo para activar las respuestas automáticas.</p>}
  </section>;
}

export default function AutomationPanel({ connection, now }: { connection: Connection; now: Date }) {
  const { ready, enabledRules } = automationReadiness(connection, now);
  const ref = { id: connection.id, username: connection.username, version: connection.updatedAt.toISOString() };
  return <>
    <AutomationControl connection={connection} now={now} />
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]">
      <section className={card} aria-labelledby="rules-heading">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 id="rules-heading" className="text-lg font-semibold text-white">Mis reglas</h2><p className="mt-1 text-sm text-slate-400">{enabledRules} activas de {connection.rules.length} creadas</p></div><span className="rounded-lg bg-white/5 px-3 py-1.5 text-xs text-slate-400">{connection.rules.length}/30</span></div>
        {connection.rules.length === 0 && <div className="rounded-xl border border-dashed border-white/12 bg-[#121420] p-7 text-center"><span className="mx-auto mb-3 grid size-11 place-items-center rounded-xl bg-indigo-500/10 text-indigo-300"><Workflow className="size-5" /></span><p className="font-semibold text-slate-200">Creá tu primera regla</p><p className="mt-2 text-sm leading-relaxed text-slate-400">Elegí una palabra clave y el mensaje que enviará Flow cuando alguien escriba o comente.</p></div>}
        {connection.rules.map(rule => {
          const ruleProps = { ...rule, version: rule.updatedAt.toISOString() };
          return <details key={`${rule.id}:${ruleProps.version}`} className="group overflow-hidden rounded-xl border border-white/8 bg-[#121420]"><summary className="flex cursor-pointer list-none items-center gap-3 p-4 hover:bg-white/4 [&::-webkit-details-marker]:hidden"><EventIcon kind={rule.kind} /><div className="min-w-0 grow"><span className="block break-words font-semibold text-white">{rule.keyword}</span><span className="mt-1 block text-xs text-slate-400">{rule.kind === 'DM' ? 'Mensaje directo' : 'Comentario'}</span></div><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${rule.enabled ? 'bg-emerald-500/10 text-emerald-300' : 'bg-white/5 text-slate-400'}`}>{rule.enabled ? 'Activa' : 'Pausada'}</span><ChevronDown className="size-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" /></summary><div className="space-y-4 border-t border-white/8 p-4"><RuleEditor connection={ref} rule={ruleProps} disabled={!ready} automationEnabled={connection.automationEnabled} /><RemoveRule connection={ref} rule={ruleProps} /></div></details>;
        })}
      </section>
      <section id="new-rule" className={card} aria-label="Nueva regla"><div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-xl bg-indigo-500/10 text-indigo-300"><Plus className="size-5" /></span><div><h2 className="text-lg font-semibold text-white">Nueva regla</h2><p className="mt-1 text-sm text-slate-400">Configurá el disparador y la respuesta.</p></div></div><p className="text-sm leading-relaxed text-slate-400">Flow reconoce palabras clave y variantes habituales. Los comentarios pueden recibir un mensaje privado y una respuesta pública opcional.</p><RuleEditor key={connection.rules.length} connection={ref} disabled={!ready || connection.rules.length >= 30} automationEnabled={connection.automationEnabled} />{!ready && <p className="text-sm text-amber-200">Habilitá la recepción de mensajes y comentarios para crear o editar reglas.</p>}{connection.rules.length >= 30 && <p className="text-sm text-amber-200">Alcanzaste el límite de 30 reglas por cuenta.</p>}</section>
    </div>
  </>;
}

const filters = [
  { id: 'all', label: 'Todas' }, { id: 'DM', label: 'Mensajes' }, { id: 'COMMENT', label: 'Comentarios' }, { id: 'LIVE_COMMENT', label: 'Comentarios de vivos' }, { id: 'pending', label: 'Pendientes' },
];
export function ActivityPanel({ connection, now, filter }: { connection: Connection; now: Date; filter?: string }) {
  const { ready } = automationReadiness(connection, now);
  const ref = { id: connection.id, username: connection.username, version: connection.updatedAt.toISOString() };
  const selected = filters.some(option => option.id === filter) ? filter : 'all';
  const events = connection.events.filter(event => selected === 'all' || selected === event.kind || selected === 'pending' && event.status === 'RECEIVED');
  return <section className={card} aria-labelledby="activity-heading">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 id="activity-heading" className="text-lg font-semibold text-white">Interacciones recientes</h2><p className="mt-1 text-sm text-slate-400">Últimas 50 interacciones registradas en los últimos 30 días.</p></div><RefreshActivity /></div>
    <div className="flex gap-1 overflow-x-auto rounded-xl border border-white/7 bg-[#121420] p-1" aria-label="Filtrar actividad">{filters.map(option => <Link key={option.id} href={option.id === 'all' ? dashboardHref('activity') : `${dashboardHref('activity')}&filter=${option.id}`} aria-current={selected === option.id ? 'page' : undefined} className={`shrink-0 rounded-lg px-3 py-2 text-sm font-medium ${selected === option.id ? 'bg-indigo-500/15 text-indigo-200' : 'text-slate-400 hover:text-white'}`}>{option.label}</Link>)}</div>
    {connection.events.length === 0 ? <EmptyActivity username={connection.username} /> : events.length === 0 ? <p className="rounded-xl border border-dashed border-white/10 p-8 text-center text-sm text-slate-400">No hay interacciones con este filtro entre los registros recientes.</p> : null}
    <div className="space-y-3">{events.map(event => <article key={`${event.id}:${event.status}`} className="space-y-4 rounded-xl border border-white/8 bg-[#121420] p-4 text-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><EventIcon kind={event.kind} /><div><h3 className="font-semibold text-white">{event.kind === 'DM' ? 'Mensaje directo' : event.kind === 'LIVE_COMMENT' ? 'Comentario en vivo' : 'Comentario'}</h3><time dateTime={event.occurredAt.toISOString()} className="mt-1 block text-xs text-slate-400">{displayDate(event.occurredAt)}</time></div></div><StatusPill status={event.status} /></div>
      {event.status !== 'DELETED' && <div className="space-y-3">
        <div className="flex flex-wrap gap-3 text-xs text-slate-400">{event.senderId && <span>Remitente de Instagram · •••{event.senderId.slice(-6)}</span>}{event.mediaId && <span className="break-all">{event.kind === 'LIVE_COMMENT' ? 'Transmisión' : 'Publicación'} · {event.mediaId}</span>}</div>
        <div className="rounded-lg border border-white/6 bg-white/3 p-3"><p className="text-xs font-medium text-slate-400">Recibido</p><p className="mt-1 whitespace-pre-wrap break-words text-slate-200">{event.text || 'Interacción sin texto disponible.'}</p></div>
        {event.responseText && <div className="rounded-lg border border-indigo-500/15 bg-indigo-500/7 p-3"><p className="text-xs font-medium text-indigo-300">Respuesta privada</p><p className="mt-1 whitespace-pre-wrap break-words text-slate-200">{event.responseText}</p></div>}
        {event.messageId && <p className="break-all text-xs text-slate-400">ID devuelto por Meta · {event.messageId}</p>}
        {event.publicReplyStatus && <p className="text-xs text-slate-400">Respuesta pública · {publicReplyLabels[event.publicReplyStatus] || 'Pendiente de revisión'}</p>}
        {ready && event.kind === 'DM' && event.senderId && event.status === 'RECEIVED' && event.authorizationAt.getTime() === connection.authorizedAt.getTime() && instagramMessagingWindowOpen('DM', event.occurredAt, now) && <ManualReplyForm connection={ref} eventId={event.id} />}
      </div>}
    </article>)}</div>
    <p className="text-xs leading-relaxed text-slate-400">Cuando Meta acepta un envío, su identificador aparece en el registro. Podés comprobar su recepción en Instagram. Flow permite responder a interacciones iniciadas por la persona dentro del plazo aplicable de Meta.</p>
  </section>;
}
