import type { Prisma } from '@prisma/client';
import { portalDb } from './portal';
import { openToken } from './portal-crypto';
import { InstagramMessagingError, sendInstagramCommentReply, sendInstagramMessage } from './instagram-messaging-api';
import { instagramAutomatedReply, instagramMessagingWindowOpen, validInstagramAutomatedReplyText, validInstagramReplyText, type InstagramAutomationKind, type InstagramInboundEvent } from './instagram-automation-events';
import { instagramKeywordCandidates } from './instagram-keywords';
import { validateInstagramComment } from './instagram-comment-validation';
import { contactAutomationPaused, recordFlowInbound, recordFlowOutgoing, removeFlowEventMessages } from './flow-contacts';
import { applyAutomationPreference, automationPreference } from './flow-message-preference';
import { flowCandidate, processFlowEvent } from './flow-engine';
import { enqueueInstagramAutomationEvent, validInstagramAutomationEventId } from './queue/instagram-automation';
import { hasInstagramBasicScope, hasInstagramMessagingScope, hasInstagramCommentsScope } from './instagram-login';

const connectionInclude = { member: { select: { disabled: true, reviewExpiresAt: true, reviewTokenHash: true } } } as const;
type Connection = Prisma.InstagramConnectionGetPayload<{ include: typeof connectionInclude }>;
type EventWithConnection = Prisma.InstagramAutomationEventGetPayload<{ include: { connection: { include: typeof connectionInclude } } }>;
type AutomationRule = Prisma.InstagramAutomationRuleGetPayload<object>;
type SendResult = 'SENT' | 'UNAVAILABLE' | 'FAILED' | 'UNCERTAIN';
type Claim = { event: EventWithConnection; responseText: string; publicReplyText: string | null; ruleId: string | null };

function activeConnection(connection: Connection, kind: InstagramAutomationKind, now: Date) {
  return !connection.member.disabled &&
    (!connection.member.reviewExpiresAt || (connection.member.reviewTokenHash && connection.member.reviewExpiresAt > now)) &&
    connection.expiresAt > now && connection.webhookSubscribed &&
    hasInstagramBasicScope(connection.grantedScopes, connection.loginType) && hasInstagramMessagingScope(connection.grantedScopes, connection.loginType) &&
    (kind === 'DM' || hasInstagramCommentsScope(connection.grantedScopes, connection.loginType));
}

// Use the existing OAuth/disconnection lock order. Do not keep a transaction
// open during network calls, and refresh the authorization just before each send.
async function lockActiveMember(tx: Prisma.TransactionClient, memberId: string) {
  const locked = await tx.portalMember.updateMany({
    where: { id: memberId, disabled: false, OR: [{ reviewExpiresAt: null }, { reviewExpiresAt: { gt: new Date() }, reviewTokenHash: { not: null } }] },
    data: { loginAttempts: { increment: 0 } },
  });
  return locked.count > 0;
}

function usableKind(kind: string): kind is InstagramAutomationKind { return kind === 'COMMENT' || kind === 'DM' || kind === 'LIVE_COMMENT'; }

async function getRule(tx: Prisma.TransactionClient, connectionId: string, kind: InstagramAutomationKind, text: string | null) {
  if (!text || kind === 'LIVE_COMMENT') return null;
  // The first configured match wins, including a deliberately disabled rule.
  const candidates = instagramKeywordCandidates(text);
  if (!candidates.length) return null;
  const rules = await tx.instagramAutomationRule.findMany({ where: { connectionId, kind, keyword: { in: candidates } } });
  return candidates.map(keyword => rules.find(rule => rule.keyword === keyword)).find(Boolean) ?? null;
}

function activeRule(rule: AutomationRule | null): rule is AutomationRule {
  return Boolean(rule?.enabled && validInstagramAutomatedReplyText(rule.responseText) && (!rule.publicReplyText || (rule.kind === 'COMMENT' && validInstagramReplyText(rule.publicReplyText))));
}

/** Accept one verified webhook event. The provider account ID is the only routing key. */
export async function ingestInstagramAutomationEvent(event: InstagramInboundEvent, loginType = 'INSTAGRAM') {
  if (loginType !== 'INSTAGRAM' && loginType !== 'UNIFIED') return 'ignored';
  const initial = await portalDb.instagramConnection.findUnique({ where: { instagramId: event.accountId }, select: { memberId: true, loginType: true } });
  if (!initial || (initial.loginType ?? 'INSTAGRAM') !== loginType) return 'ignored';
  const queued = await portalDb.$transaction(async tx => {
    if (event.deleted) {
      // Deletion notices also apply to a paused or expired account. The member
      // lock serializes this cleanup with reconnection and revocation.
      const locked = await tx.portalMember.updateMany({ where: { id: initial.memberId }, data: { loginAttempts: { increment: 0 } } });
      if (!locked.count) return null;
    } else if (!await lockActiveMember(tx, initial.memberId)) return null;
    const connection = await tx.instagramConnection.findUnique({ where: { instagramId: event.accountId }, include: connectionInclude });
    if (!connection || connection.memberId !== initial.memberId || (connection.loginType ?? 'INSTAGRAM') !== loginType) return null;
    const key = { connectionId: connection.id, kind: event.kind, externalId: event.externalId };
    const where = { connectionId_kind_externalId: key };

    if (event.deleted) {
      // A deletion may arrive before the original event. Retain a content-free
      // tombstone until retention expires to prevent a delayed replay sending.
      const scrub = { status: 'DELETED', text: null, senderId: null, mediaId: null, responseText: null, messageId: null, errorCode: null, publicReplyStatus: null };
      const previous = await tx.instagramAutomationEvent.findUnique({ where });
      if (previous) await removeFlowEventMessages(tx, previous.id);
      if (event.occurredAt > new Date(Date.now() - 30 * 86400_000)) {
        await tx.instagramAutomationEvent.upsert({ where, create: { ...key, ...scrub, authorizationAt: connection.authorizedAt, occurredAt: event.occurredAt }, update: scrub });
      } else {
        await tx.instagramAutomationEvent.updateMany({ where: key, data: scrub });
      }
      return null;
    }

    const now = new Date();
    if (!activeConnection(connection, event.kind, now) || connection.authorizedAt > event.occurredAt || !instagramMessagingWindowOpen(event.kind, event.occurredAt, now)) return null;
    const preference = event.kind === 'DM' ? automationPreference(event.text) : null;
    const paused = event.kind === 'DM' && await contactAutomationPaused(tx, connection.id, event.senderId, connection.authorizedAt);
    const rule = connection.automationEnabled && !paused && !preference ? await getRule(tx, connection.id, event.kind, event.text) : null;
    const flow = connection.automationEnabled && !paused && !preference && await flowCandidate(tx, connection.id, event);
    const status = activeRule(rule) || flow ? 'QUEUED' : event.kind === 'DM' ? 'RECEIVED' : 'SKIPPED';
    const keepContent = status !== 'SKIPPED';
    const stored = await tx.instagramAutomationEvent.upsert({ where, update: {}, create: {
      ...key, authorizationAt: connection.authorizedAt, senderId: keepContent ? event.senderId : null,
      mediaId: keepContent ? event.mediaId : null, text: keepContent ? event.text : null, occurredAt: event.occurredAt, status,
    } });
    if (stored.kind === 'DM' && stored.status !== 'DELETED' && stored.senderId && stored.authorizationAt.getTime() === connection.authorizedAt.getTime()) {
      const contact = await recordFlowInbound(tx, { connectionId: connection.id, senderId: stored.senderId, authorizationAt: stored.authorizationAt, eventId: stored.id, externalId: stored.externalId, text: stored.text, occurredAt: stored.occurredAt });
      const accepted = automationPreference(stored.text);
      if (accepted && contact) {
        await applyAutomationPreference(tx, contact, accepted, stored.occurredAt);
        if (stored.status === 'QUEUED') await tx.instagramAutomationEvent.updateMany({ where: { id: stored.id, status: 'QUEUED' }, data: { status: 'RECEIVED' } });
        return null;
      }
    }
    return stored.status === 'QUEUED' && stored.authorizationAt.getTime() === connection.authorizedAt.getTime() ? stored.id : null;
  });
  if (!queued) return 'recorded_or_ignored';
  // If publish fails, Meta retries the notification. Re-publish the same
  // persisted ID; a maintenance task may do the same for stranded QUEUED rows.
  await enqueueInstagramAutomationEvent(queued);
  return 'queued';
}

function allowedEvent(event: EventWithConnection, now: Date) {
  return usableKind(event.kind) && activeConnection(event.connection, event.kind, now) &&
    event.authorizationAt.getTime() === event.connection.authorizedAt.getTime() &&
    event.occurredAt >= event.authorizationAt && instagramMessagingWindowOpen(event.kind, event.occurredAt, now);
}

async function claimEvent(eventId: string, manual?: { memberId: string; text: string }): Promise<Claim | null> {
  if (!validInstagramAutomationEventId(eventId)) return null;
  const initial = await portalDb.instagramAutomationEvent.findUnique({ where: { id: eventId }, select: { connection: { select: { memberId: true } } } });
  const owner = initial?.connection.memberId;
  if (!owner || (manual && owner !== manual.memberId)) return null;

  return portalDb.$transaction(async tx => {
    if (!await lockActiveMember(tx, owner)) return null;
    const event = await tx.instagramAutomationEvent.findUnique({ where: { id: eventId }, include: { connection: { include: connectionInclude } } });
    const requiredStatus = manual ? 'RECEIVED' : 'QUEUED';
    if (!event || event.connection.memberId !== owner || event.status !== requiredStatus) return null;
    const finish = (status: string, errorCode: string | null = null) => tx.instagramAutomationEvent.updateMany({ where: { id: eventId, status: requiredStatus }, data: {
      status, errorCode, ...(status === 'SKIPPED' && event.kind !== 'DM' ? { text: null, senderId: null, mediaId: null } : {}),
    } });
    // Manual replies are only to a received DM inside its own window.
    if (!allowedEvent(event, new Date()) || !usableKind(event.kind) || (manual && event.kind !== 'DM') || (event.kind === 'DM' && !event.senderId)) {
      if (!manual) await finish('SKIPPED', 'ineligible_event');
      return null;
    }
    // A LIVE_COMMENT can only be sent by an eligible published flow. When no
    // such flow remains, finish the event without falling through to rules.
    if (event.kind === 'LIVE_COMMENT') {
      await finish('SKIPPED', 'no_live_flow');
      return null;
    }
    if (manual && event.senderId) {
      const contact = await tx.flowContact.findUnique({ where: { connectionId_instagramScopedId_authorizationAt: { connectionId: event.connectionId, instagramScopedId: event.senderId, authorizationAt: event.authorizationAt } }, select: { id: true } });
      if (contact && await tx.flowInboxMessage.findFirst({ where: { contactId: contact.id, direction: 'OUT', status: 'PROCESSING' }, select: { id: true } })) return null;
      if (await tx.flowRun.findFirst({ where: { connectionId: event.connectionId, participantId: event.senderId, authorizationAt: event.authorizationAt, status: 'PROCESSING' }, select: { id: true } })) return null;
      if (contact) await tx.flowContact.update({ where: { id: contact.id }, data: { automationPaused: true, unread: false } });
    }
    const paused = !manual && event.kind === 'DM' && await contactAutomationPaused(tx, event.connectionId, event.senderId!, event.authorizationAt);
    const rule = !manual && event.connection.automationEnabled && !paused ? await getRule(tx, event.connectionId, event.kind, event.text) : null;
    if (!manual && !activeRule(rule)) {
      await finish(event.kind === 'DM' ? 'RECEIVED' : 'SKIPPED');
      return null;
    }
    const responseText = manual ? manual.text.trim() : instagramAutomatedReply(rule!.responseText);
    const publicReplyText = !manual && event.kind === 'COMMENT' ? rule!.publicReplyText : null;
    if (!validInstagramReplyText(responseText)) return null;
    const claimed = await tx.instagramAutomationEvent.updateMany({
      where: { id: eventId, status: requiredStatus },
      data: { status: 'PROCESSING', responseText, publicReplyStatus: publicReplyText ? 'PENDING' : null, errorCode: null },
    });
    if (claimed.count && event.kind === 'DM' && event.senderId) {
      await recordFlowOutgoing(tx, { connectionId: event.connectionId, senderId: event.senderId, authorizationAt: event.authorizationAt, sourceKey: `event:${event.id}:OUT`, text: responseText, status: 'PROCESSING', eventId: event.id, origin: manual ? 'HUMAN' : 'AUTOMATION' });
    }
    return claimed.count ? { event, responseText, publicReplyText, ruleId: rule?.id ?? null } : null;
  });
}

// Recheck the connection, authorization generation, rule and deletion/expiry just
// before a write. Disconnect or pause can stop a queued send, never undo an
// external request that was already in flight.
async function recheckClaim(claim: Claim, status: 'PROCESSING' | 'SENT') {
  const current = await portalDb.instagramAutomationEvent.findUnique({ where: { id: claim.event.id }, include: { connection: { include: connectionInclude } } });
  if (!current || current.status !== status || !allowedEvent(current, new Date()) ||
    current.connectionId !== claim.event.connectionId || current.connection.memberId !== claim.event.connection.memberId ||
    current.connection.instagramId !== claim.event.connection.instagramId || current.connection.loginType !== claim.event.connection.loginType || current.connection.encryptedToken !== claim.event.connection.encryptedToken) return null;
  if (claim.ruleId) {
    if (!current.connection.automationEnabled || !usableKind(current.kind)) return null;
    if (current.kind === 'DM' && current.senderId && await contactAutomationPaused(portalDb, current.connectionId, current.senderId, current.authorizationAt)) return null;
    const rule = await getRule(portalDb, current.connectionId, current.kind, current.text);
    if (!activeRule(rule) || rule.id !== claim.ruleId || instagramAutomatedReply(rule.responseText) !== claim.responseText ||
      (current.kind === 'COMMENT' && rule.publicReplyText !== claim.publicReplyText)) return null;
  }
  return current;
}

function sanitizedFailure(error: unknown): { status: 'FAILED' | 'UNCERTAIN'; errorCode: string } {
  if (!(error instanceof InstagramMessagingError)) return { status: 'UNCERTAIN', errorCode: 'uncertain_result' };
  const errorCode = /^(meta_http_4\d\d_code_\d+|invalid_id|invalid_text|missing_token|configuration|uncertain_result)$/.test(error.reason) ? error.reason : 'api_failure';
  return { status: error.uncertain ? 'UNCERTAIN' : 'FAILED', errorCode };
}

async function completeClaim(claim: Claim): Promise<SendResult> {
  const id = claim.event.id;
  const write = (data: Prisma.InstagramAutomationEventUpdateManyMutationInput) => portalDb.$transaction(async tx => {
    const result = await tx.instagramAutomationEvent.updateMany({ where: { id, status: 'PROCESSING' }, data });
    if (result.count && claim.event.kind === 'DM' && typeof data.status === 'string') {
      await tx.flowInboxMessage.updateMany({ where: { eventId: id, direction: 'OUT', status: 'PROCESSING' }, data: { status: data.status, ...(typeof data.messageId === 'string' ? { metaMessageId: data.messageId } : {}) } });
    }
    return result;
  });
  let token: string;
  try { token = openToken(claim.event.connection.encryptedToken, claim.event.connection.memberId); }
  catch { await write({ status: 'FAILED', errorCode: 'token_unavailable', publicReplyStatus: claim.publicReplyText ? 'SKIPPED' : null }); return 'FAILED'; }

  if (claim.event.kind === 'COMMENT') {
    const actualCommentDate = await validateInstagramComment(claim.event, token);
    if (!actualCommentDate) {
      await write({ status: 'SKIPPED', errorCode: 'comment_not_eligible', text: null, senderId: null, mediaId: null, responseText: null, publicReplyStatus: claim.publicReplyText ? 'SKIPPED' : null });
      return 'UNAVAILABLE';
    }
    await write({ occurredAt: actualCommentDate });
  }

  const current = await recheckClaim(claim, 'PROCESSING');
  if (!current || (current.kind === 'DM' && !current.senderId)) {
    await write({ status: 'SKIPPED', errorCode: 'authorization_or_rule_changed', publicReplyStatus: claim.publicReplyText ? 'SKIPPED' : null });
    return 'UNAVAILABLE';
  }

  let messageId: string;
  try {
    const recipient = current.kind === 'COMMENT' ? { comment_id: current.externalId } : { id: current.senderId! };
    ({ messageId } = await sendInstagramMessage(token, current.connection.instagramId, recipient, claim.responseText, undefined, undefined, current.connection.loginType));
  } catch (error) {
    const result = sanitizedFailure(error);
    await write({ ...result, publicReplyStatus: claim.publicReplyText ? 'SKIPPED' : null });
    return result.status;
  }

  // Once a send may have happened, never release the durable claim for retry.
  // If persistence fails, PROCESSING remains until maintenance marks UNCERTAIN.
  const completed = await write({ status: 'SENT', messageId });
  if (!completed.count || !claim.publicReplyText) return 'SENT';

  const updatePublic = (publicReplyStatus: string) => portalDb.instagramAutomationEvent.updateMany({ where: { id, status: 'SENT', publicReplyStatus: 'PENDING' }, data: { publicReplyStatus } });
  try {
    const ready = await recheckClaim(claim, 'SENT');
    if (!ready || ready.publicReplyStatus !== 'PENDING') { await updatePublic('SKIPPED'); return 'SENT'; }
    await sendInstagramCommentReply(token, ready.externalId, claim.publicReplyText, ready.connection.loginType);
    await updatePublic('SENT');
  } catch (error) {
    await updatePublic(sanitizedFailure(error).status);
  }
  return 'SENT';
}

export async function processInstagramAutomationEvent(eventId: string): Promise<SendResult> {
  const flow = await processFlowEvent(eventId);
  if (flow !== null) return flow;
  const claimed = await claimEvent(eventId);
  return claimed ? completeClaim(claimed) : 'UNAVAILABLE';
}

export async function sendManualInstagramReply(memberId: string, eventId: string, text: string): Promise<SendResult> {
  if (!validInstagramReplyText(text)) return 'UNAVAILABLE';
  const claimed = await claimEvent(eventId, { memberId, text });
  return claimed ? completeClaim(claimed) : 'UNAVAILABLE';
}
