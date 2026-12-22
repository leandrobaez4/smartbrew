import { beforeEach, expect, it, vi } from 'vitest';
import type { Prisma } from '@prisma/client';
import type { FlowWorkspaceContext } from './flow-workspace';
import { segmentWhere } from './flow-contact-segments';
import { bulkUpdateContacts, mutateContactSegment, mutateReplySnippet } from './flow-crm-tools';

const m = vi.hoisted(() => ({ authorize: vi.fn(), cancel: vi.fn(), tx: {
  instagramConnection: { findFirst: vi.fn() }, flowContact: { findMany: vi.fn(), updateMany: vi.fn() },
  flowInboxMessage: { findFirst: vi.fn() }, flowWorkspaceMembership: { findFirst: vi.fn() },
  flowContactSegment: { count: vi.fn(), create: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
  flowReplySnippet: { count: vi.fn(), create: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
} }));
vi.mock('./flow-workspace', () => ({ authorizeFlowWorkspace: m.authorize, FLOW_WORKSPACE_AGENTS: ['OWNER','ADMIN','AGENT'] }));
vi.mock('./flow-inbox', () => ({ cancelPendingContactRuns: m.cancel }));
const authorizedAt = new Date('2026-11-01T00:00:00Z');
const scope = { workspaceId: 'space-a', connectionId: 'connection-a', authorizationAt: authorizedAt.toISOString() };
const context = { workspaceId: 'space-a', ownerId: 'space-a', actorId: 'agent-a', role: 'AGENT', review: false } as FlowWorkspaceContext;
const manager = { ...context, role: 'ADMIN' } as FlowWorkspaceContext;
const tx = m.tx as unknown as Prisma.TransactionClient;
const contacts = [{ id: 'a', connectionId: scope.connectionId, authorizationAt: authorizedAt, instagramScopedId: '123', tags: ['original'] }, { id: 'b', connectionId: scope.connectionId, authorizationAt: authorizedAt, instagramScopedId: '456', tags: [] }];
const where = { connectionId: scope.connectionId, authorizationAt: authorizedAt, id: { in: ['a','b'] } };

beforeEach(() => {
  vi.resetAllMocks(); m.authorize.mockResolvedValue(true); m.tx.instagramConnection.findFirst.mockResolvedValue({ id: scope.connectionId, authorizedAt }); m.tx.flowContact.findMany.mockResolvedValue(contacts); m.tx.flowContactSegment.count.mockResolvedValue(0); m.tx.flowReplySnippet.count.mockResolvedValue(0); m.tx.flowContactSegment.deleteMany.mockResolvedValue({ count: 1 });
});
it('scopes the whole requested set to workspace and credential epoch before mutating', async () => {
  expect(await bulkUpdateContacts(tx, context, scope, { ids: ['a','b'], operation: 'tag-add', tag: 'new' })).toBe(2);
  expect(m.tx.flowContact.findMany).toHaveBeenCalledWith(expect.objectContaining({ where }));
  expect(m.tx.flowContact.updateMany).toHaveBeenCalledWith({ where: { ...where, id: 'a' }, data: { tags: ['original','new'] } });
  expect(m.tx.flowContact.updateMany).toHaveBeenCalledWith({ where: { ...where, id: 'b' }, data: { tags: ['new'] } });
  m.tx.flowContact.updateMany.mockClear();
  expect(await bulkUpdateContacts(tx, context, { ...scope, authorizationAt: new Date(0).toISOString() }, { ids: ['a','b'], operation: 'pause' })).toBeNull();
  expect(await bulkUpdateContacts(tx, context, scope, { ids: ['a','attacker'], operation: 'close' })).toBeNull();
  expect(m.tx.flowContact.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { ...where, id: { in: ['a','attacker'] } } }));
});
it('rejects cross-tenant IDs, roles, and unauthorized assignment atomically', async () => {
  m.tx.flowContact.findMany.mockResolvedValue([contacts[0]]);
  expect(await bulkUpdateContacts(tx, context, scope, { ids: ['a','outsider'], operation: 'tag-remove', tag: 'original' })).toBeNull();
  expect(m.tx.flowContact.updateMany).not.toHaveBeenCalled();
  m.tx.flowContact.findMany.mockResolvedValue(contacts);
  expect(await bulkUpdateContacts(tx, context, scope, { ids: ['a','b'], operation: 'assign', assignee: 'foreign-agent' })).toBeNull();
  expect(m.tx.flowWorkspaceMembership.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ workspaceId: 'space-a', memberId: 'foreign-agent' }) }));
  m.authorize.mockResolvedValue(false);
  expect(await bulkUpdateContacts(tx, context, scope, { ids: ['a','b'], operation: 'pause' })).toBeNull();
  expect(m.cancel).not.toHaveBeenCalled();
  expect(m.tx.flowContact.updateMany).not.toHaveBeenCalled();
});
it('cancels pending executions before pausing; refuses resume when sending', async () => {
  expect(await bulkUpdateContacts(tx, context, scope, { ids: ['a','b'], operation: 'pause' })).toBe(2);
  expect(m.cancel).toHaveBeenCalledWith(tx, contacts[0]);
  expect(m.cancel).toHaveBeenCalledWith(tx, contacts[1]);
  expect(m.tx.flowContact.updateMany).toHaveBeenCalledWith({ where, data: { automationPaused: true } });
  m.tx.flowInboxMessage.findFirst.mockResolvedValue({ id: 'manual-send' });
  expect(await bulkUpdateContacts(tx, context, scope, { ids: ['a','b'], operation: 'resume' })).toBeNull();
  m.tx.flowInboxMessage.findFirst.mockResolvedValue(null);
  m.tx.flowContact.findMany.mockResolvedValue([{ ...contacts[0], automationOptedOut: true }, contacts[1]]);
  expect(await bulkUpdateContacts(tx, context, scope, { ids: ['a','b'], operation: 'resume' })).toBeNull();
});
it('builds dynamic AND segment filters with checked keys and rolling time bounds', () => {
  const now = new Date('2026-11-03T12:00:00Z');
  expect(segmentWhere([{ type: 'tag', value: 'customer' }, { type: 'no-tag', value: 'closed' }, { type: 'field', key: 'interest', value: 'info' }, { type: 'recent', days: 1 }], now)).toEqual({ AND: [{ tags: { has: 'customer' } }, { NOT: { tags: { has: 'closed' } } }, { fields: { path: ['interest'], equals: 'info' } }, { lastInboundAt: { gte: new Date('2026-11-02T12:00:00Z'), lte: now } }] });
  expect(segmentWhere([{ type: 'field', key: '__proto__', value: 'x' }])).toBeNull();
  expect(segmentWhere([{ type: 'raw', query: '*' }])).toBeNull();
});
it('allows only admins to author segments and canned replies in selected scope', async () => {
  const segment = { id: '', name: 'Interested', operation: 'save', conditions: [{ type: 'tag', value: 'interested' }] };
  expect(await mutateContactSegment(tx, context, scope, segment)).toBe(false);
  expect(await mutateContactSegment(tx, manager, scope, segment)).toBe(true);
  expect(m.tx.flowContactSegment.create).toHaveBeenCalledWith({ data: { connectionId: scope.connectionId, authorizationAt: authorizedAt, name: segment.name, conditions: segment.conditions } });
  expect(await mutateReplySnippet(tx, context, scope, { id: '', operation: 'save', title: 'Hola', text: 'Hola' })).toBe(false);
  expect(await mutateReplySnippet(tx, manager, scope, { id: '', operation: 'save', title: 'Hola', text: 'Hola' })).toBe(true);
  expect(m.tx.flowReplySnippet.create).toHaveBeenCalledWith({ data: { connectionId: scope.connectionId, title: 'Hola', text: 'Hola' } });
});
