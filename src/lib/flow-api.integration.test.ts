import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const testUrl = process.env.INSTAGRAM_MVP_TEST_DATABASE_URL;
vi.mock('./portal', async () => {
  const { PrismaClient } = await import('@prisma/client');
  return { portalDb: new PrismaClient({ datasourceUrl: process.env.INSTAGRAM_MVP_TEST_DATABASE_URL || 'postgresql://unused@127.0.0.1:1/unused_test' }) };
});

import { portalDb } from './portal';
import { issueFlowApiToken, readFlowApi } from './flow-api';
import { hashSecret } from './portal-crypto';

describe.skipIf(!testUrl)('Flow API on disposable PostgreSQL', () => {
  const suffix = randomUUID();
  const [ownerA, ownerB, admin] = ['a', 'b', 'admin'].map(label => `api-${label}-${suffix}`);
  const safeDb = () => testUrl && ['127.0.0.1', 'localhost'].includes(new URL(testUrl).hostname) && new URL(testUrl).pathname.endsWith('_test');
  beforeAll(() => { if (!safeDb()) throw Error('Use a disposable local _test database'); });
  afterAll(async () => {
    if (safeDb()) await portalDb.portalMember.deleteMany({ where: { id: { in: [ownerA, ownerB, admin] } } });
    await portalDb.$disconnect();
  });

  it('enforces tenant, generation, scope, pagination, lifetime, concurrent cap and collaborator restrictions', async () => {
    const authorizationAt = new Date(Date.now() - 120_000);
    const previous = new Date(authorizationAt.getTime() - 86_400_000);
    const now = new Date();
    const [a, b] = await Promise.all([ownerA, ownerB].map((memberId, index) => portalDb.instagramConnection.create({ data: {
      member: { create: { id: memberId, email: `${memberId}@example.invalid` } }, instagramId: `api-account-${suffix}-${index}`, metaSubjectIdHash: `api-hash-${suffix}-${index}`, username: 'api_test', encryptedToken: 'synthetic', expiresAt: new Date(now.getTime() + 3_600_000), authorizedAt: authorizationAt,
    } })));
    await portalDb.portalMember.create({ data: { id: admin, email: `${admin}@example.invalid`, ownsFlowWorkspace: false } });
    await portalDb.flowWorkspace.create({ data: { id: ownerA, name: 'Test A', memberships: { create: [{ memberId: ownerA, role: 'OWNER' }, { memberId: admin, role: 'ADMIN' }] } } });
    const ids = ['contact-a', 'contact-b', 'contact-old', 'contact-other'].map(id => `${id}-${suffix}`);
    await portalDb.flowContact.createMany({ data: [
      { id: ids[0], connectionId: a.id, instagramScopedId: '111', authorizationAt, displayName: 'Ada', automationOptedOut: true, fields: { email: 'ada@example.invalid', phone: '+54 9 1234 5678', custom: 'Yes', password: 'do-not-export' } },
      { id: ids[1], connectionId: a.id, instagramScopedId: '222', authorizationAt, displayName: 'Bea' },
      { id: ids[2], connectionId: a.id, instagramScopedId: '333', authorizationAt: previous, displayName: 'Old' },
      { id: ids[3], connectionId: b.id, instagramScopedId: '444', authorizationAt, displayName: 'Other' },
    ] });
    await portalDb.flowCatalogProduct.createMany({ data: [{ connectionId: a.id, name: 'A', description: 'A', url: 'https://example.invalid/a' }, { connectionId: b.id, name: 'B', description: 'B', url: 'https://example.invalid/b' }] });
    await portalDb.instagramAutomationEvent.createMany({ data: [
      { connectionId: a.id, kind: 'DM', externalId: 'old', authorizationAt: previous, occurredAt: previous, status: 'SENT' },
      { connectionId: a.id, kind: 'DM', externalId: 'new', authorizationAt, occurredAt: authorizationAt, status: 'SENT' },
      { connectionId: b.id, kind: 'DM', externalId: 'other', authorizationAt, occurredAt: authorizationAt, status: 'SENT' },
    ] });

    const token = issueFlowApiToken();
    expect(token.tokenHash).toBe(hashSecret(token.token));
    const key = await portalDb.flowApiKey.create({ data: { tokenHash: token.tokenHash, prefix: token.prefix, name: 'CRM', connectionId: a.id, createdById: admin, authorizationAt, scopes: ['CONTACTS', 'CATALOG', 'ANALYTICS'], expiresAt: new Date(now.getTime() + 3_600_000), rateWindowStart: now } });
    expect(JSON.stringify(key)).not.toContain(token.token);
    const query = (resource: string, search = '', at = now, bearer = token.token) => readFlowApi(resource, `Bearer ${bearer}`, new URLSearchParams(search), at);
    expect((await query('contacts', '', now, 'sbf_' + '0'.repeat(64))).status).toBe(401);
    expect((await query('contacts', 'limit=101')).status).toBe(400);
    const first = await query('contacts', 'limit=1');
    expect(first).toMatchObject({ status: 200, body: { items: [{ id: ids[0], displayName: 'Ada', automationOptedOut: true, fields: { email: 'ada@example.invalid', custom: 'Yes' } }], nextCursor: ids[0] } });
    expect(JSON.stringify(first)).not.toMatch(/do-not-export|instagramScopedId|encryptedToken|notes/);
    const second = await query('contacts', `limit=1&cursor=${ids[0]}`);
    expect(second).toMatchObject({ body: { items: [{ id: ids[1] }], nextCursor: null } });
    expect(await query('catalog')).toMatchObject({ status: 200, body: { items: [{ name: 'A' }], nextCursor: null } });
    expect(await query('analytics', 'period=7', new Date(Date.now() + 1000))).toMatchObject({ status: 200, body: { metrics: { contacts: 2, events: 1, emails: 1, phones: 1 } } });
    await portalDb.flowApiKey.update({ where: { id: key.id }, data: { scopes: ['CONTACTS'], requestCount: 58 } });
    expect((await query('catalog')).status).toBe(403);
    const concurrent = await Promise.all([query('contacts'), query('contacts'), query('contacts')]);
    expect(concurrent.map(x => x.status).sort()).toEqual([200, 429, 429]);
    expect(concurrent.filter(x => x.status === 429).every(x => x.retryAfter === 60)).toBe(true);
    expect((await query('contacts', '', new Date(now.getTime() + 60_001))).status).toBe(200);
    expect((await query('contacts', '', new Date(now.getTime() + 3_600_001))).status).toBe(401);
    await portalDb.flowWorkspaceMembership.update({ where: { workspaceId_memberId: { workspaceId: ownerA, memberId: admin } }, data: { role: 'EDITOR' } });
    expect((await query('contacts')).status).toBe(401);
    await portalDb.flowWorkspaceMembership.update({ where: { workspaceId_memberId: { workspaceId: ownerA, memberId: admin } }, data: { role: 'ADMIN' } });
    await portalDb.instagramConnection.update({ where: { id: a.id }, data: { authorizedAt: new Date() } });
    expect((await query('contacts')).status).toBe(401);
    await portalDb.instagramConnection.delete({ where: { id: a.id } });
    expect(await portalDb.flowApiKey.count({ where: { id: key.id } })).toBe(0);
  }, 20_000);
});
