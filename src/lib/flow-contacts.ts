import type { Prisma } from '@prisma/client';

export function contactKey(connectionId: string, instagramScopedId: string, authorizationAt: Date) {
  return { connectionId_instagramScopedId_authorizationAt: { connectionId, instagramScopedId, authorizationAt } };
}

export async function contactAutomationPaused(tx: Prisma.TransactionClient, connectionId: string, senderId: string, authorizationAt: Date) {
  const contact = await tx.flowContact.findUnique({ where: contactKey(connectionId, senderId, authorizationAt), select: { automationPaused: true, automationOptedOut: true } });
  return Boolean(contact?.automationPaused || contact?.automationOptedOut);
}

/** Called under the same owner lock as ingestion. Duplicate events must not reopen read chats. */
export async function recordFlowInbound(tx: Prisma.TransactionClient, data: {
  connectionId: string; senderId: string; authorizationAt: Date; eventId: string; externalId: string; text: string | null; occurredAt: Date;
}) {
  const where = contactKey(data.connectionId, data.senderId, data.authorizationAt);
  const contact = await tx.flowContact.upsert({ where, update: {}, create: {
    ...where.connectionId_instagramScopedId_authorizationAt, lastInboundAt: data.occurredAt,
  } });
  const result = await tx.flowInboxMessage.createMany({ skipDuplicates: true, data: {
    contactId: contact.id, authorizationAt: data.authorizationAt, sourceKey: `event:${data.eventId}:IN`, direction: 'IN', origin: 'INSTAGRAM',
    text: data.text, status: 'RECEIVED', eventId: data.eventId, metaMessageId: data.externalId, occurredAt: data.occurredAt,
  } });
  if (!result.count) return contact;
  // Delayed delivery cannot move the conversation's messaging window backwards.
  return tx.flowContact.update({ where: { id: contact.id }, data: {
    status: 'OPEN', unread: true, lastInboundAt: !contact.lastInboundAt || contact.lastInboundAt < data.occurredAt ? data.occurredAt : contact.lastInboundAt,
  } });
}

/** Only record an outgoing message against an already confirmed DM identity. */
export async function recordFlowOutgoing(tx: Prisma.TransactionClient, data: {
  connectionId: string; senderId: string; authorizationAt: Date; sourceKey: string;
  text: string; status: string; metaMessageId?: string | null; eventId?: string | null; occurredAt?: Date; origin?: 'AUTOMATION' | 'HUMAN';
}) {
  if (data.eventId && !await tx.instagramAutomationEvent.findFirst({ where: { id: data.eventId, connectionId: data.connectionId, senderId: data.senderId, authorizationAt: data.authorizationAt, status: { not: 'DELETED' } }, select: { id: true } })) return null;
  const contact = await tx.flowContact.findUnique({ where: contactKey(data.connectionId, data.senderId, data.authorizationAt), select: { id: true } });
  if (!contact) return null;
  const where = { contactId_sourceKey: { contactId: contact.id, sourceKey: data.sourceKey } };
  return tx.flowInboxMessage.upsert({ where, create: {
    ...where.contactId_sourceKey, authorizationAt: data.authorizationAt, direction: 'OUT', origin: data.origin ?? 'AUTOMATION',
    text: data.text, status: data.status, metaMessageId: data.metaMessageId, eventId: data.eventId, occurredAt: data.occurredAt ?? new Date(),
  }, update: { status: data.status, metaMessageId: data.metaMessageId } });
}

/** An unsent event clears its associated timeline data and messaging eligibility. */
export async function removeFlowEventMessages(tx: Prisma.TransactionClient, eventId: string) {
  const contacts = await tx.flowInboxMessage.findMany({ where: { eventId }, select: { contactId: true }, distinct: ['contactId'] });
  await tx.flowInboxMessage.deleteMany({ where: { eventId } });
  // The source or latest user input of a flow may contain the unsent text.
  await tx.flowRun.deleteMany({ where: { OR: [{ sourceEventId: eventId }, { currentEventId: eventId }] } });
  for (const { contactId } of contacts) {
    const newest = await tx.flowInboxMessage.findFirst({ where: { contactId, direction: 'IN' }, orderBy: { occurredAt: 'desc' }, select: { occurredAt: true } });
    await tx.flowContact.updateMany({ where: { id: contactId }, data: { lastInboundAt: newest?.occurredAt ?? null } });
  }
}
