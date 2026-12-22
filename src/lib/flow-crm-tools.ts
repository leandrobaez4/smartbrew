import type { Prisma } from '@prisma/client';
import { authorizeFlowWorkspace, FLOW_WORKSPACE_AGENTS, type FlowWorkspaceContext } from './flow-workspace';
import { cancelPendingContactRuns } from './flow-inbox';
import { segmentConditionsSchema } from './flow-contact-segments';
import { validInstagramReplyText } from './instagram-automation-events';

const bulkOperations = new Set(['tag-add', 'tag-remove', 'assign', 'pause', 'resume', 'close', 'open', 'read', 'unread']);
const validId = (id: string) => /^[a-zA-Z0-9_-]{1,128}$/.test(id);
export type CrmScope = { connectionId: string; workspaceId: string; authorizationAt: string };

async function currentCrmConnection(tx: Prisma.TransactionClient, context: FlowWorkspaceContext, scope: CrmScope) {
  if (context.review || context.workspaceId !== scope.workspaceId || !validId(scope.connectionId)) return null;
  if (!await authorizeFlowWorkspace(tx, context, FLOW_WORKSPACE_AGENTS)) return null;
  const connection = await tx.instagramConnection.findFirst({ where: { id: scope.connectionId, memberId: context.ownerId }, select: { id: true, authorizedAt: true } });
  if (!connection || connection.authorizedAt.toISOString() !== scope.authorizationAt) return null;
  return connection;
}

export async function bulkUpdateContacts(tx: Prisma.TransactionClient, context: FlowWorkspaceContext, scope: CrmScope, input: { ids: string[]; operation: string; tag?: string; assignee?: string }) {
  const ids = [...new Set(input.ids)];
  if (ids.length === 0 || ids.length > 100 || !ids.every(validId) || !bulkOperations.has(input.operation)) return null;
  const connection = await currentCrmConnection(tx, context, scope);
  if (!connection) return null;
  const where = { connectionId: connection.id, authorizationAt: connection.authorizedAt, id: { in: ids } };
  const contacts = await tx.flowContact.findMany({ where, select: { id: true, connectionId: true, authorizationAt: true, instagramScopedId: true, tags: true, automationOptedOut: true } });
  if (contacts.length !== ids.length || contacts.some(contact => !ids.includes(contact.id))) return null;
  if (input.operation === 'assign') {
    const assignee = input.assignee ?? '';
    if (assignee && !validId(assignee)) return null;
    if (assignee && assignee !== context.ownerId && !await tx.flowWorkspaceMembership.findFirst({ where: { workspaceId: context.workspaceId, memberId: assignee, role: { in: ['ADMIN', 'AGENT'] }, member: { disabled: false } }, select: { memberId: true } })) return null;
    await tx.flowContact.updateMany({ where, data: { assignedMemberId: assignee || null } });
  } else if (input.operation === 'tag-add' || input.operation === 'tag-remove') {
    const tag = input.tag?.trim();
    if (!tag || tag.length > 50) return null;
    if (input.operation === 'tag-add' && contacts.some(contact => !contact.tags.includes(tag) && contact.tags.length >= 100)) return null;
    for (const contact of contacts) await tx.flowContact.updateMany({ where: { ...where, id: contact.id }, data: { tags: input.operation === 'tag-add' ? [...new Set([...contact.tags, tag])] : contact.tags.filter(item => item !== tag) } });
  } else if (input.operation === 'pause') {
    for (const contact of contacts) await cancelPendingContactRuns(tx, contact);
    await tx.flowContact.updateMany({ where, data: { automationPaused: true } });
  } else if (input.operation === 'resume') {
    // A simultaneous human send must retain its own pause until completion.
    if (contacts.some(contact => contact.automationOptedOut)) return null;
    if (await tx.flowInboxMessage.findFirst({ where: { contactId: { in: ids }, direction: 'OUT', status: 'PROCESSING' }, select: { id: true } })) return null;
    await tx.flowContact.updateMany({ where, data: { automationPaused: false } });
  } else if (input.operation === 'close' || input.operation === 'open') {
    await tx.flowContact.updateMany({ where, data: { status: input.operation === 'close' ? 'CLOSED' : 'OPEN', unread: false } });
  } else {
    await tx.flowContact.updateMany({ where, data: { unread: input.operation === 'unread' } });
  }
  return contacts.length;
}

export async function mutateContactSegment(tx: Prisma.TransactionClient, context: FlowWorkspaceContext, scope: CrmScope, input: { id: string; operation: string; name: string; conditions: unknown }) {
  if (!['OWNER','ADMIN'].includes(context.role)) return false;
  const connection = await currentCrmConnection(tx, context, scope);
  if (!connection) return false;
  const where = { connectionId: connection.id, authorizationAt: connection.authorizedAt };
  if (input.operation === 'delete') return validId(input.id) && (await tx.flowContactSegment.deleteMany({ where: { ...where, id: input.id } })).count === 1;
  if (input.operation !== 'save' || !input.name || input.name.length > 80) return false;
  const conditions = segmentConditionsSchema.safeParse(input.conditions);
  if (!conditions.success) return false;
  if (input.id) return validId(input.id) && (await tx.flowContactSegment.updateMany({ where: { ...where, id: input.id }, data: { name: input.name, conditions: conditions.data } })).count === 1;
  if (await tx.flowContactSegment.count({ where }) >= 30) return false;
  await tx.flowContactSegment.create({ data: { ...where, name: input.name, conditions: conditions.data } });
  return true;
}

export async function mutateReplySnippet(tx: Prisma.TransactionClient, context: FlowWorkspaceContext, scope: CrmScope, input: { id: string; operation: string; title: string; text: string }) {
  if (!['OWNER','ADMIN'].includes(context.role)) return false;
  const connection = await currentCrmConnection(tx, context, scope);
  if (!connection) return false;
  const where = { connectionId: connection.id };
  if (input.operation === 'delete') return validId(input.id) && (await tx.flowReplySnippet.deleteMany({ where: { ...where, id: input.id } })).count === 1;
  if (input.operation !== 'save' || !input.title || input.title.length > 80 || !validInstagramReplyText(input.text)) return false;
  if (input.id) return validId(input.id) && (await tx.flowReplySnippet.updateMany({ where: { ...where, id: input.id }, data: { title: input.title, text: input.text } })).count === 1;
  if (await tx.flowReplySnippet.count({ where }) >= 40) return false;
  await tx.flowReplySnippet.create({ data: { ...where, title: input.title, text: input.text } });
  return true;
}
