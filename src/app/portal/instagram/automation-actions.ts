'use server';

import { Prisma, type InstagramConnection } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { portalDb } from '@/lib/portal';
import { requirePersonalFlowWorkspace } from '@/lib/flow-workspace';
import { openToken } from '@/lib/portal-crypto';
import { hasAutomationScopes, instagramProfile } from '@/lib/instagram-login';
import { inspectUnifiedToken, unifiedInstagramProfile } from '@/lib/instagram-unified-login';
import { instagramSubjectHash } from '../../../lib/instagram-signed-request';
import { subscribeInstagramAutomation } from '@/lib/instagram-messaging-api';
import { instagramAutomationQueueReady } from '@/lib/queue/instagram-automation';
import { instagramMessagingWindowOpen, normalizeInstagramKeyword, validInstagramAutomatedReplyText, validInstagramReplyText } from '../../../lib/instagram-automation-events';
import { sendManualInstagramReply } from '@/lib/instagram-automation';

type FormState = { message: string; success?: boolean };
type ConnectionRef = { id: string; version: string };
const changed = 'La conexión o la regla cambió. Actualizá la página y volvé a intentarlo.';
const unavailable = 'La cuenta todavía no está lista para automatizar. Revisá la autorización y la conexión de mensajes y comentarios.';
const unavailableQueue = 'La recepción de mensajes no está disponible. Contactá al administrador de SmartBrew.';

function field(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}

function validId(value: string) {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}

function connectionRef(form: FormData): ConnectionRef | null {
  const id = field(form, 'connectionId');
  const version = field(form, 'version');
  return validId(id) && version.length <= 40 && Number.isFinite(Date.parse(version)) ? { id, version } : null;
}

function readyToSubscribe(connection: InstagramConnection) {
  return connection.expiresAt > new Date() && hasAutomationScopes(connection.grantedScopes, connection.loginType);
}

function servicesReady(loginType?: string) {
  return Boolean((loginType === 'UNIFIED' ? process.env.INSTAGRAM_UNIFIED_APP_SECRET : process.env.INSTAGRAM_WEBHOOK_APP_SECRET || process.env.INSTAGRAM_OAUTH_CLIENT_SECRET) && (loginType === 'UNIFIED' ? process.env.INSTAGRAM_UNIFIED_WEBHOOK_VERIFY_TOKEN : process.env.INSTAGRAM_WEBHOOK_VERIFY_TOKEN) && instagramAutomationQueueReady());
}

function refreshPortal() {
  revalidatePath('/portal/instagram');
  revalidatePath('/admin/instagram');
}

// Serialize configuration writes with connection replacement, revocation and
// the worker's claim. Never update a connection selected by the browser alone.
async function hasActiveAutomations(tx: Prisma.TransactionClient, connectionId: string) {
  if (await tx.instagramAutomationRule.count({ where: { connectionId, enabled: true } })) return true;
  return Boolean(await tx.flowAutomation.count({ where: { connectionId, enabled: true, publishedVersionId: { not: null } } }));
}

async function withConnection<T>(memberId: string, ref: ConnectionRef, run: (tx: Prisma.TransactionClient, connection: InstagramConnection) => Promise<T>) {
  return portalDb.$transaction(async tx => {
    const active = await tx.portalMember.updateMany({
      where: { id: memberId, disabled: false, ownsFlowWorkspace: true, OR: [{ reviewExpiresAt: null }, { reviewExpiresAt: { gt: new Date() }, reviewTokenHash: { not: null } }] },
      data: { loginAttempts: { increment: 0 } },
    });
    if (!active.count) throw Error(changed);
    const connection = await tx.instagramConnection.findUnique({ where: { memberId } });
    if (!connection || connection.id !== ref.id || connection.updatedAt.toISOString() !== ref.version) throw Error(changed);
    return run(tx, connection);
  });
}

function knownError(error: unknown) {
  return error instanceof Error && [changed, unavailable, unavailableQueue].includes(error.message) ? error.message : 'No pudimos guardar el cambio. Intentá nuevamente.';
}

export async function connectInstagramAutomation(_state: FormState, form: FormData): Promise<FormState> {
  const session = await requirePersonalFlowWorkspace();
  const ref = connectionRef(form);
  const refreshLive = field(form, 'refreshLive') === 'yes';
  if (!ref || field(form, 'confirm') !== 'yes') return { message: 'Confirmá la recepción de mensajes y comentarios de la cuenta conectada.' };
  try {
    const connection = await withConnection(session.memberId, ref, async (_tx, connection) => {
      if (!readyToSubscribe(connection)) throw Error(unavailable);
      if (!servicesReady(connection.loginType)) throw Error(unavailableQueue);
      return connection;
    });
    if (!connection.webhookSubscribed || refreshLive) {
      const token = openToken(connection.encryptedToken, session.memberId);
      if (connection.loginType === 'UNIFIED') {
        const [profile, inspection] = await Promise.all([unifiedInstagramProfile(token, connection.instagramId), inspectUnifiedToken(token)]);
        if (profile.user_id !== connection.instagramId || instagramSubjectHash(inspection.subjectId) !== connection.unifiedSubjectIdHash) throw Error(unavailable);
        await subscribeInstagramAutomation(token, connection.instagramId, connection.loginType);
      } else {
        const profile = await instagramProfile(token);
        if (profile.user_id !== connection.instagramId || instagramSubjectHash(profile.id) !== connection.metaSubjectIdHash) throw Error(unavailable);
        await subscribeInstagramAutomation(token, connection.instagramId);
      }
      // Persist subscription only for the exact authorization used for the API
      // request; a disconnected/replaced account cannot be enabled by a late response.
      await withConnection(session.memberId, ref, async (tx, current) => {
        if (!readyToSubscribe(current) || current.authorizedAt.getTime() !== connection.authorizedAt.getTime() || current.encryptedToken !== connection.encryptedToken || current.loginType !== connection.loginType) throw Error(changed);
        await tx.instagramConnection.update({ where: { id: current.id }, data: { webhookSubscribed: true } });
      });
    }
    refreshPortal();
    return { message: refreshLive ? 'Recepción actualizada para mensajes, comentarios y transmisiones en vivo.' : 'Recepción habilitada. Configurá tus reglas y activá las respuestas automáticas cuando estén listas.', success: true };
  } catch (error) {
    const message = knownError(error);
    return { message: message === 'No pudimos guardar el cambio. Intentá nuevamente.' ? 'No se pudo confirmar la suscripción de Instagram. Revisá los permisos y volvé a intentarlo.' : message };
  }
}

export async function setInstagramAutomationEnabled(_state: FormState, form: FormData): Promise<FormState> {
  const session = await requirePersonalFlowWorkspace();
  const ref = connectionRef(form);
  const requested = field(form, 'enabled');
  if (!ref || !['yes', 'no'].includes(requested)) return { message: changed };
  const enabled = requested === 'yes';
  if (enabled && field(form, 'confirm') !== 'yes') return { message: 'Confirmá que autorizás las respuestas automáticas.' };
  try {
    await withConnection(session.memberId, ref, async (tx, connection) => {
      if (enabled && (!readyToSubscribe(connection) || !connection.webhookSubscribed)) throw Error(unavailable);
      if (enabled && !servicesReady(connection.loginType)) throw Error(unavailableQueue);
      if (enabled && !await hasActiveAutomations(tx, connection.id)) throw Error('no_active_rules');
      await tx.instagramConnection.update({ where: { id: connection.id }, data: { automationEnabled: enabled } });
    });
    refreshPortal();
    return { message: enabled ? 'Respuestas automáticas activadas.' : 'Respuestas automáticas pausadas. Podés seguir respondiendo manualmente.', success: true };
  } catch (error) {
    return { message: error instanceof Error && error.message === 'no_active_rules' ? 'Activá al menos una regla o publicá un flujo antes de habilitar la automatización.' : knownError(error) };
  }
}

export async function saveInstagramAutomationRule(_state: FormState, form: FormData): Promise<FormState> {
  const session = await requirePersonalFlowWorkspace();
  const ref = connectionRef(form);
  if (!ref) return { message: changed };
  const kind = field(form, 'kind');
  const keyword = normalizeInstagramKeyword(field(form, 'keyword'));
  const responseText = field(form, 'responseText').trim();
  const publicReplyText = field(form, 'publicReplyText').trim();
  const ruleId = field(form, 'ruleId');
  const ruleVersion = field(form, 'ruleVersion');
  const enabled = form.get('enabled') === 'yes';
  if (!['DM', 'COMMENT'].includes(kind) || !keyword || keyword.length > 80 || !validInstagramAutomatedReplyText(responseText)) {
    return { message: 'Ingresá una palabra clave de hasta 80 caracteres y una respuesta que no supere los 1000 bytes junto con el aviso de respuesta automática.' };
  }
  if (publicReplyText && (kind !== 'COMMENT' || !validInstagramReplyText(publicReplyText))) return { message: 'La respuesta pública solo se permite para comentarios y debe tener hasta 1000 bytes.' };
  if (ruleId && (!validId(ruleId) || ruleVersion.length > 40 || !Number.isFinite(Date.parse(ruleVersion)))) return { message: changed };

  try {
    await withConnection(session.memberId, ref, async (tx, connection) => {
      if (!readyToSubscribe(connection) || !connection.webhookSubscribed) throw Error(unavailable);
      const data = { kind, keyword, responseText, publicReplyText: publicReplyText || null, enabled };
      if (ruleId) {
        const updated = await tx.instagramAutomationRule.updateMany({ where: { id: ruleId, connectionId: connection.id, updatedAt: new Date(ruleVersion) }, data });
        if (!updated.count) throw Error(changed);
      } else {
        if (await tx.instagramAutomationRule.count({ where: { connectionId: connection.id } }) >= 30) throw Error('rule_limit');
        await tx.instagramAutomationRule.create({ data: { ...data, connectionId: connection.id } });
      }
      if (connection.automationEnabled && !await hasActiveAutomations(tx, connection.id)) {
        await tx.instagramConnection.update({ where: { id: connection.id }, data: { automationEnabled: false } });
      }
    });
    refreshPortal();
    return { message: 'Regla guardada.', success: true };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return { message: 'Ya existe una regla de ese tipo con esa palabra clave. Editá la regla existente.' };
    return { message: error instanceof Error && error.message === 'rule_limit' ? 'Alcanzaste el límite de 30 reglas por cuenta.' : knownError(error) };
  }
}

export async function removeInstagramAutomationRule(_state: FormState, form: FormData): Promise<FormState> {
  const session = await requirePersonalFlowWorkspace();
  const ref = connectionRef(form);
  const id = field(form, 'ruleId');
  const ruleVersion = field(form, 'ruleVersion');
  if (!ref || !validId(id) || ruleVersion.length > 40 || !Number.isFinite(Date.parse(ruleVersion)) || field(form, 'confirm') !== 'yes') {
    return { message: 'Confirmá que querés eliminar esta regla.' };
  }
  try {
    await withConnection(session.memberId, ref, async (tx, connection) => {
      const removed = await tx.instagramAutomationRule.deleteMany({ where: { id, connectionId: connection.id, updatedAt: new Date(ruleVersion) } });
      if (!removed.count) throw Error(changed);
      if (connection.automationEnabled && !await hasActiveAutomations(tx, connection.id)) {
        await tx.instagramConnection.update({ where: { id: connection.id }, data: { automationEnabled: false } });
      }
    });
    refreshPortal();
    return { message: 'Regla eliminada.', success: true };
  } catch (error) {
    return { message: knownError(error) };
  }
}

export async function manualInstagramReply(_state: FormState, form: FormData): Promise<FormState> {
  const session = await requirePersonalFlowWorkspace();
  const ref = connectionRef(form);
  const eventId = field(form, 'eventId');
  const text = field(form, 'responseText').trim();
  if (!ref || !validId(eventId) || !validInstagramReplyText(text) || field(form, 'confirm') !== 'yes') {
    return { message: 'Ingresá un mensaje de hasta 1000 bytes y confirmá el envío.' };
  }
  try {
    await withConnection(session.memberId, ref, async (tx, connection) => {
      if (!readyToSubscribe(connection) || !connection.webhookSubscribed) throw Error(unavailable);
      const event = await tx.instagramAutomationEvent.findFirst({ where: { id: eventId, connectionId: connection.id, kind: 'DM', status: 'RECEIVED', authorizationAt: connection.authorizedAt } });
      if (!event || !event.senderId || !instagramMessagingWindowOpen('DM', event.occurredAt)) throw Error(changed);
    });
    const result = await sendManualInstagramReply(session.memberId, eventId, text);
    refreshPortal();
    const messages = {
      SENT: 'Respuesta aceptada por Meta. Comprobá su recepción en Instagram.',
      UNAVAILABLE: 'El mensaje ya no está disponible para responder. Actualizá la actividad.',
      FAILED: 'Meta no aceptó el mensaje. Revisá la actividad y la conexión.',
      UNCERTAIN: 'No pudimos confirmar el envío. Comprobá la conversación directamente en Instagram.',
    };
    return { message: messages[result], success: result === 'SENT' };
  } catch (error) {
    return { message: knownError(error) };
  }
}
