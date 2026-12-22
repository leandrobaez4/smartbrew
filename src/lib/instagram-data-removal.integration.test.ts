import { randomUUID, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const testUrl = process.env.INSTAGRAM_MVP_TEST_DATABASE_URL;
vi.mock('@/lib/portal', async () => {
  const { PrismaClient } = await import('@prisma/client');
  return { portalDb: new PrismaClient({ datasourceUrl: process.env.INSTAGRAM_MVP_TEST_DATABASE_URL || 'postgresql://unused@127.0.0.1:1/unused_test' }) };
});
vi.mock('./smartbrew-instagram-credential', () => ({ revokeSmartBrewInstagramCredential: vi.fn(async () => 0) }));
import { portalDb } from '@/lib/portal';
import { removeInstagramData, removeUnifiedInstagramData } from './instagram-data-removal';
import { instagramSubjectHash } from './instagram-signed-request';

describe.skipIf(!testUrl)('Provider-specific data removal on disposable PostgreSQL', () => {
  const suffix = randomUUID();
  const subjectId = BigInt(`0x${randomBytes(6).toString('hex')}`).toString();
  const otherSubjectId = BigInt(`0x${randomBytes(6).toString('hex')}`).toString();
  const legacySubjectId = BigInt(`0x${randomBytes(6).toString('hex')}`).toString();
  const receiptHashes: string[] = [];
  const memberIds = ['migrated', 'deleted', 'unrelated', 'legacy'].map(label => `removal-${label}-${suffix}`);
  const safeDb = () => testUrl && ['127.0.0.1', 'localhost'].includes(new URL(testUrl).hostname) && new URL(testUrl).pathname.endsWith('_test');
  const callback = (issuedAt: Date) => {
    const requestHash = randomBytes(32).toString('hex');
    receiptHashes.push(requestHash);
    return { issuedAt, requestHash };
  };
  beforeAll(() => {
    if (!safeDb()) throw Error('Use a disposable local _test database');
    vi.stubEnv('INSTAGRAM_TOKEN_ENCRYPTION_KEY', 'c'.repeat(64));
  });
  afterAll(async () => {
    if (safeDb()) {
      await portalDb.portalMember.deleteMany({ where: { id: { in: memberIds } } });
      await portalDb.instagramAuthorizationGuard.deleteMany({ where: { metaSubjectIdHash: { in: [subjectId, otherSubjectId, legacySubjectId].map(instagramSubjectHash) } } });
      await portalDb.instagramDataDeletionReceipt.deleteMany({ where: { requestHash: { in: receiptHashes } } });
    }
    vi.unstubAllEnvs();
    await portalDb.$disconnect();
  });

  it('fans out across BISU connections, preserves newer Unified reauthorization, and isolates legacy history deletion', async () => {
    const legacyEpoch = new Date('2026-11-01T10:00:00Z');
    const unifiedEpoch = new Date('2026-11-02T10:00:00Z');
    const newEpoch = new Date('2026-11-04T10:00:00Z');
    const expiredEpoch = new Date('2026-11-03T10:00:00Z');
    const [migrated, deleted, unrelated, legacy] = await Promise.all(memberIds.map((memberId, i) => portalDb.instagramConnection.create({ data: {
      member: { create: { id: memberId, email: `${memberId}@example.invalid`, sessions: { create: { tokenHash: `session-${memberId}`, expiresAt: new Date(Date.now() + 60_000) } } } },
      instagramId: BigInt(`0x${randomBytes(6).toString('hex')}`).toString(), metaSubjectIdHash: i === 0 ? instagramSubjectHash(legacySubjectId) : `legacy-hash-${memberId}`,
      loginType: i === 3 ? 'INSTAGRAM' : 'UNIFIED', unifiedSubjectIdHash: i === 3 ? instagramSubjectHash(subjectId) : instagramSubjectHash(i === 2 ? otherSubjectId : subjectId),
      legacyAuthorizationEndedAt: i === 0 ? unifiedEpoch : null, authorizedAt: i === 0 ? newEpoch : i === 3 ? legacyEpoch : unifiedEpoch,
      username: 'fixture', encryptedToken: 'synthetic', expiresAt: new Date(Date.now() + 3600_000), automationEnabled: true, webhookSubscribed: true,
    } })));
    const epochs = [legacyEpoch, unifiedEpoch, newEpoch];
    const automation = await portalDb.flowAutomation.create({ data: { connectionId: migrated.id, title: 'Fixture', draft: {} } });
    const version = await portalDb.flowVersion.create({ data: { automationId: automation.id, number: 1, graph: {} } });
    for (const [index, authorizationAt] of epochs.entries()) {
      await portalDb.flowContact.create({ data: { connectionId: migrated.id, instagramScopedId: '111', authorizationAt, displayName: `Contact ${index}` } });
      const event = await portalDb.instagramAutomationEvent.create({ data: { connectionId: migrated.id, kind: 'DM', externalId: `external-${index}`, text: `Message ${index}`, authorizationAt, occurredAt: authorizationAt, status: 'SENT' } });
      await portalDb.flowContactSegment.create({ data: { connectionId: migrated.id, authorizationAt, name: `Segment ${index}`, conditions: [] } });
      await portalDb.flowApiKey.create({ data: { connectionId: migrated.id, createdById: migrated.memberId, authorizationAt, name: `Key ${index}`, prefix: 'synthetic', tokenHash: randomBytes(32).toString('hex'), scopes: ['CONTACTS'], expiresAt: new Date(Date.now() + 60_000) } });
      await portalDb.flowRun.create({ data: { automationId: automation.id, versionId: version.id, connectionId: migrated.id, sourceEventId: event.id, currentEventId: event.id, authorizationAt, lastInteractionAt: authorizationAt, status: 'COMPLETED', steps: { create: { nodeId: 'welcome', sequence: 1, status: 'SENT' } } } });
      await portalDb.flowTrackedLink.create({ data: { id: `tracked-${suffix}-${index}`, automationId: automation.id, authorizationAt, destination: 'https://example.invalid/link', destinationHash: randomBytes(32).toString('hex'), clicks: { create: { day: authorizationAt, count: 1 } } } });
    }
    for (const connection of [deleted, unrelated, legacy]) {
      await portalDb.flowContact.create({ data: { connectionId: connection.id, instagramScopedId: '222', authorizationAt: connection.authorizedAt, displayName: 'Contact' } });
    }

    // A legacy deletion delivered after switching to Unified must erase the
    // old provider's retained generation without touching either Unified epoch.
    const legacyDeletion = callback(new Date('2026-11-05T10:00:00Z'));
    expect(await removeInstagramData(legacySubjectId, 'delete', legacyDeletion)).toMatchObject({ matched: true, replayed: false });
    expect(await portalDb.instagramConnection.findUniqueOrThrow({ where: { id: migrated.id } })).toMatchObject({ loginType: 'UNIFIED', authorizedAt: newEpoch });
    expect(await portalDb.flowContact.findMany({ where: { connectionId: migrated.id }, orderBy: { authorizationAt: 'asc' }, select: { authorizationAt: true } })).toEqual([{ authorizationAt: unifiedEpoch }, { authorizationAt: newEpoch }]);
    expect(await portalDb.instagramAutomationEvent.count({ where: { connectionId: migrated.id, authorizationAt: legacyEpoch } })).toBe(0);
    expect(await portalDb.flowContactSegment.count({ where: { connectionId: migrated.id, authorizationAt: legacyEpoch } })).toBe(0);
    expect(await portalDb.flowApiKey.count({ where: { connectionId: migrated.id, authorizationAt: legacyEpoch } })).toBe(0);
    expect(await portalDb.flowRun.count({ where: { connectionId: migrated.id, authorizationAt: legacyEpoch } })).toBe(0);
    expect(await portalDb.flowStepRun.count({ where: { run: { connectionId: migrated.id, authorizationAt: { in: [unifiedEpoch, newEpoch] } } } })).toBe(2);
    expect(await portalDb.flowTrackedLink.count({ where: { automationId: automation.id, authorizationAt: legacyEpoch } })).toBe(0);
    expect(await portalDb.portalSession.count({ where: { memberId: migrated.memberId } })).toBe(1);

    const request = callback(expiredEpoch);
    const results = await Promise.all([removeUnifiedInstagramData(subjectId, 'delete', request), removeUnifiedInstagramData(subjectId, 'delete', request)]);
    expect(results).toEqual(expect.arrayContaining([expect.objectContaining({ matched: true, replayed: false }), expect.objectContaining({ matched: true, replayed: true })]));
    expect(results[0].confirmationCode).toBe(results[1].confirmationCode);
    expect(await portalDb.instagramConnection.findUnique({ where: { id: deleted.id } })).toBeNull();
    expect(await portalDb.flowContact.count({ where: { connectionId: deleted.id } })).toBe(0);
    expect(await portalDb.portalSession.count({ where: { memberId: deleted.memberId } })).toBe(0);
    expect(await portalDb.instagramConnection.findUnique({ where: { id: migrated.id } })).not.toBeNull();
    for (const connection of [migrated, unrelated, legacy]) expect(await portalDb.portalSession.count({ where: { memberId: connection.memberId } })).toBe(1);
    expect(await portalDb.flowContact.findMany({ where: { connectionId: migrated.id }, select: { authorizationAt: true } })).toEqual([{ authorizationAt: newEpoch }]);
    expect(await portalDb.instagramAutomationEvent.findMany({ where: { connectionId: migrated.id }, select: { authorizationAt: true } })).toEqual([{ authorizationAt: newEpoch }]);
    expect(await portalDb.flowContactSegment.findMany({ where: { connectionId: migrated.id }, select: { authorizationAt: true } })).toEqual([{ authorizationAt: newEpoch }]);
    expect(await portalDb.flowApiKey.findMany({ where: { connectionId: migrated.id }, select: { authorizationAt: true } })).toEqual([{ authorizationAt: newEpoch }]);
    expect(await portalDb.flowRun.findMany({ where: { connectionId: migrated.id }, select: { authorizationAt: true } })).toEqual([{ authorizationAt: newEpoch }]);
    expect(await portalDb.flowTrackedLink.findMany({ where: { automationId: automation.id }, select: { authorizationAt: true } })).toEqual([{ authorizationAt: newEpoch }]);
    expect(await portalDb.flowLinkClickDay.count({ where: { link: { automationId: automation.id } } })).toBe(1);
    expect(await portalDb.instagramConnection.count({ where: { id: { in: [unrelated.id, legacy.id] } } })).toBe(2);
    const record = await portalDb.instagramDataDeletionReceipt.findUniqueOrThrow({ where: { requestHash: request.requestHash } });
    expect(record).toMatchObject({ completedAt: expect.any(Date), matchedData: true });
  }, 20_000);
});
