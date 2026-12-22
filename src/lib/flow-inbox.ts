import type { Prisma } from '@prisma/client';
import { portalDb } from './portal';
import { authorizeFlowWorkspace, FLOW_WORKSPACE_AGENTS, type FlowWorkspaceContext } from './flow-workspace';
import { instagramMessagingWindowOpen, validInstagramReplyText } from './instagram-automation-events';
import { hasAutomationScopes } from './instagram-login';
import { InstagramMessagingError, sendInstagramMessage } from './instagram-messaging-api';
import { openToken } from './portal-crypto';

export async function cancelPendingContactRuns(tx: Prisma.TransactionClient, input: { connectionId: string; instagramScopedId: string; authorizationAt: Date }) {
  const pendingRuns = await tx.flowRun.findMany({ where: { connectionId: input.connectionId, participantId: input.instagramScopedId, authorizationAt: input.authorizationAt, status: { in: ['READY', 'WAITING', 'DELAYED'] } }, select: { id: true, currentEventId: true } });
  if (pendingRuns.length) {
    await tx.flowRun.updateMany({ where: { id: { in: pendingRuns.map(run => run.id) } }, data: { status: 'CANCELLED', currentNode: null, dueAt: null, lastText: null } });
    await tx.instagramAutomationEvent.updateMany({ where: { id: { in: pendingRuns.map(run => run.currentEventId) }, status: 'PROCESSING' }, data: { status: 'RECEIVED' } });
  }
}

export async function authorizedInboxContact(tx: Prisma.TransactionClient, context: FlowWorkspaceContext, connectionId: string, contactId: string) {
  if (!await authorizeFlowWorkspace(tx, context, FLOW_WORKSPACE_AGENTS)) return null;
  const contact = await tx.flowContact.findFirst({ where: { id: contactId, connectionId, connection: { memberId: context.ownerId } }, include: { connection: true } });
  if (!contact || contact.authorizationAt.getTime() !== contact.connection.authorizedAt.getTime()) return null;
  return contact;
}

function currentWindow(contact: NonNullable<Awaited<ReturnType<typeof authorizedInboxContact>>>, now = new Date()) {
  return contact.connection.expiresAt > now && contact.connection.webhookSubscribed && hasAutomationScopes(contact.connection.grantedScopes, contact.connection.loginType) &&
    contact.lastInboundAt !== null && contact.lastInboundAt >= contact.authorizationAt && instagramMessagingWindowOpen('DM', contact.lastInboundAt, now);
}

/** A durable, per-form send claim. An ambiguous delivery remains visible and is never retried. */
export async function sendFlowInboxReply(context: FlowWorkspaceContext, input: { connectionId: string; contactId: string; requestId: string; text: string }) {
  const { contactId, connectionId, requestId } = input;
  const text = input.text.trim();
  if (!validInstagramReplyText(text) || !/^[a-f0-9]{32}$/.test(requestId)) return 'INVALID';
  const sourceKey = `manual:${requestId}`;
  const claim = await portalDb.$transaction(async tx => {
    const contact = await authorizedInboxContact(tx, context, connectionId, contactId);
    if (!contact || !currentWindow(contact)) return null;
    const existing = await tx.flowInboxMessage.findUnique({ where: { contactId_sourceKey: { contactId, sourceKey } }, select: { id: true } });
    if (existing) return null;
    // User takeover must serialize with legacy claims, using the same owner lock.
    const pendingRuns = await tx.flowRun.findMany({ where: { connectionId, participantId: contact.instagramScopedId, authorizationAt: contact.authorizationAt, status: { in: ['READY', 'WAITING', 'DELAYED'] } }, select: { id: true, currentEventId: true } });
    const processing = await tx.instagramAutomationEvent.findFirst({ where: { connectionId, authorizationAt: contact.authorizationAt, kind: 'DM', senderId: contact.instagramScopedId, status: 'PROCESSING', id: { notIn: pendingRuns.map(run => run.currentEventId) } }, select: { id: true } });
    const outgoing = await tx.flowInboxMessage.findFirst({ where: { contactId, direction: 'OUT', status: 'PROCESSING' }, select: { id: true } });
    const flow = await tx.flowRun.findFirst({ where: { connectionId, participantId: contact.instagramScopedId, authorizationAt: contact.authorizationAt, status: 'PROCESSING' }, select: { id: true } });
    if (processing || outgoing || flow) return null;
    if (pendingRuns.length) await cancelPendingContactRuns(tx, contact);
    await tx.flowContact.updateMany({ where: { id: contactId }, data: { automationPaused: true, status: 'OPEN', unread: false } });
    const message = await tx.flowInboxMessage.create({ data: {
      contactId, authorizationAt: contact.authorizationAt, sourceKey, direction: 'OUT', origin: 'HUMAN', text, status: 'PROCESSING', occurredAt: new Date(),
    } });
    return { contact, message };
  });
  if (!claim) return 'UNAVAILABLE';
  const write = (status: string, metaMessageId?: string) => portalDb.flowInboxMessage.updateMany({ where: { id: claim.message.id, status: 'PROCESSING' }, data: { status, metaMessageId } });
  const ready = await portalDb.$transaction(async tx => {
    const contact = await authorizedInboxContact(tx, context, connectionId, contactId);
    return contact && currentWindow(contact) && contact.automationPaused && contact.authorizationAt.getTime() === claim.contact.authorizationAt.getTime() &&
      contact.connection.loginType === claim.contact.connection.loginType && contact.connection.encryptedToken === claim.contact.connection.encryptedToken ? contact : null;
  });
  if (!ready) { await write('SKIPPED'); return 'UNAVAILABLE'; }
  let token: string;
  try { token = openToken(ready.connection.encryptedToken, ready.connection.memberId); }
  catch { await write('FAILED'); return 'FAILED'; }
  let metaMessageId: string;
  try { ({ messageId: metaMessageId } = await sendInstagramMessage(token, ready.connection.instagramId, { id: ready.instagramScopedId }, text, undefined, undefined, ready.connection.loginType)); }
  catch (error) {
    const status = error instanceof InstagramMessagingError && !error.uncertain ? 'FAILED' : 'UNCERTAIN';
    await write(status);
    return status;
  }
  await write('SENT', metaMessageId);
  return 'SENT';
}
