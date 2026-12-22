import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FlowWorkspaceContext } from './flow-workspace';
import { segmentWhere } from './flow-contact-segments';
import { bulkUpdateContacts, mutateContactSegment, mutateReplySnippet } from './flow-crm-tools';

const databaseUrl = process.env.INSTAGRAM_MVP_TEST_DATABASE_URL;
vi.mock('./portal', async () => {
  const { PrismaClient } = await import('@prisma/client');
  return { portalDb: new PrismaClient({ datasourceUrl: process.env.INSTAGRAM_MVP_TEST_DATABASE_URL || 'postgresql://unused@127.0.0.1:1/unused_test' }) };
});
import { portalDb } from './portal';

describe.skipIf(!databaseUrl)('CRM tools on a disposable PostgreSQL database', () => {
  const suffix = randomUUID();
  const ownerId = `crm-${suffix}`;
  const otherOwnerId = `crm-other-${suffix}`;
  const safeDatabase = () => databaseUrl && ['127.0.0.1', 'localhost'].includes(new URL(databaseUrl).hostname) && new URL(databaseUrl).pathname.endsWith('_test');

  beforeAll(() => { if (!safeDatabase()) throw Error('Only a disposable local _test database is allowed'); });
  afterAll(async () => {
    if (safeDatabase()) await portalDb.portalMember.deleteMany({ where: { id: { in: [ownerId, otherOwnerId] } } });
    await portalDb.$disconnect();
  });

  it('keeps saved filters dynamic, mutations scoped, and connection deletion cascading', async () => {
    const now = new Date();
    const authorizedAt = new Date(now.getTime() - 100_000);
    const expiresAt = new Date(now.getTime() + 100_000);
    const connectionData = { username: 'crm_test', encryptedToken: 'unused', expiresAt, authorizedAt };
    const connection = await portalDb.instagramConnection.create({ data: { ...connectionData, instagramId: `crm-a-${suffix}`, metaSubjectIdHash: `crm-a-${suffix}`, member: { create: { id: ownerId, email: `${ownerId}@example.invalid` } } } });
    const other = await portalDb.instagramConnection.create({ data: { ...connectionData, instagramId: `crm-b-${suffix}`, metaSubjectIdHash: `crm-b-${suffix}`, member: { create: { id: otherOwnerId, email: `${otherOwnerId}@example.invalid` } } } });
    const session = await portalDb.portalSession.create({ data: { tokenHash: suffix, memberId: ownerId, expiresAt }, include: { member: true } });
    const context: FlowWorkspaceContext = { workspaceId: ownerId, ownerId, name: 'CRM test', actorId: ownerId, session, role: 'OWNER', isOwner: true, canManage: true, canReply: true, review: false };
    const scope = { workspaceId: ownerId, connectionId: connection.id, authorizationAt: authorizedAt.toISOString() };
    const contact = await portalDb.flowContact.create({ data: { connectionId: connection.id, instagramScopedId: '1111', authorizationAt: authorizedAt, tags: ['lead'], fields: { interest: 'coffee' }, lastInboundAt: now } });
    const stale = await portalDb.flowContact.create({ data: { connectionId: connection.id, instagramScopedId: '1111', authorizationAt: new Date(0), tags: ['lead'], fields: { interest: 'coffee' }, lastInboundAt: now } });
    const foreign = await portalDb.flowContact.create({ data: { connectionId: other.id, instagramScopedId: '1111', authorizationAt: authorizedAt, tags: ['lead'], fields: { interest: 'coffee' }, lastInboundAt: now } });
    const conditions = [{ type: 'tag', value: 'lead' }, { type: 'field', key: 'interest', value: 'coffee' }, { type: 'recent', days: 7 }];
    expect(await portalDb.$transaction(tx => mutateContactSegment(tx, context, scope, { id: '', operation: 'save', name: 'Recent leads', conditions }))).toBe(true);
    const segment = await portalDb.flowContactSegment.findFirstOrThrow({ where: { connectionId: connection.id, authorizationAt: authorizedAt } });
    const where = { connectionId: connection.id, authorizationAt: authorizedAt, ...segmentWhere(segment.conditions, now) };
    expect((await portalDb.flowContact.findMany({ where })).map(row => row.id)).toEqual([contact.id]);
    for (const invalid of [stale.id, foreign.id]) {
      expect(await portalDb.$transaction(tx => bulkUpdateContacts(tx, context, scope, { ids: [contact.id, invalid], operation: 'tag-remove', tag: 'lead' }))).toBeNull();
      expect(await portalDb.flowContact.count({ where })).toBe(1);
    }
    expect(await portalDb.$transaction(tx => bulkUpdateContacts(tx, context, scope, { ids: [contact.id], operation: 'tag-remove', tag: 'lead' }))).toBe(1);
    expect(await portalDb.flowContact.count({ where })).toBe(0);
    expect(await portalDb.$transaction(tx => bulkUpdateContacts(tx, context, scope, { ids: [contact.id], operation: 'assign', assignee: ownerId }))).toBe(1);
    expect((await portalDb.flowContact.findUniqueOrThrow({ where: { id: contact.id } })).assignedMemberId).toBe(ownerId);
    expect(await portalDb.$transaction(tx => mutateReplySnippet(tx, context, scope, { id: '', operation: 'save', title: 'Saludo', text: 'Hola 👋' }))).toBe(true);
    const snippet = await portalDb.flowReplySnippet.findFirstOrThrow({ where: { connectionId: connection.id } });
    expect(snippet.text).toBe('Hola 👋');
    await portalDb.instagramConnection.delete({ where: { id: connection.id } });
    expect(await portalDb.flowContactSegment.count({ where: { id: segment.id } })).toBe(0);
    expect(await portalDb.flowReplySnippet.count({ where: { id: snippet.id } })).toBe(0);
    expect(await portalDb.flowContact.count({ where: { id: foreign.id } })).toBe(1);
  });
});
