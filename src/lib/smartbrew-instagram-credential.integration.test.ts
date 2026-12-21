import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const testUrl = process.env.INSTAGRAM_MVP_TEST_DATABASE_URL;

vi.mock('./portal', async () => {
  const { PrismaClient } = await import('@prisma/client');
  return { portalDb: new PrismaClient({ datasourceUrl: process.env.INSTAGRAM_MVP_TEST_DATABASE_URL || 'postgresql://unused@127.0.0.1:1/unused_test' }) };
});

import { portalDb } from './portal';
import { getSmartBrewInstagramCredential, refreshSmartBrewInstagramCredential, revokeSmartBrewInstagramCredential, saveSmartBrewInstagramCredential } from './smartbrew-instagram-credential';
import { instagramSubjectHash } from './instagram-signed-request';
import { markInstagramAuthorizationRevoked } from './instagram-authorization-guard';

describe.skipIf(!testUrl)('SmartBrew credential with PostgreSQL', () => {
  const local = testUrl && new URL(testUrl);
  const disposable = local && ['127.0.0.1', 'localhost'].includes(local.hostname) && local.pathname.endsWith('_test');
  const accountId = '100000000003';
  const subjectId = '100000000004';
  const day = 86_400_000;

  beforeAll(async () => {
    if (!disposable) throw new Error('Use a disposable localhost database whose name ends with _test');
    vi.stubEnv('INSTAGRAM_ACCOUNT_ID', accountId);
    vi.stubEnv('INSTAGRAM_ACCESS_TOKEN', 'test-old-static');
    vi.stubEnv('INSTAGRAM_TOKEN_ENCRYPTION_KEY', 'a'.repeat(64));
    await portalDb.smartBrewInstagramCredential.deleteMany();
    await portalDb.instagramAuthorizationGuard.deleteMany({ where: { metaSubjectIdHash: instagramSubjectHash(subjectId) } });
  });

  afterAll(async () => {
    if (disposable) {
      await portalDb.smartBrewInstagramCredential.deleteMany();
      await portalDb.instagramAuthorizationGuard.deleteMany({ where: { metaSubjectIdHash: instagramSubjectHash(subjectId) } });
    }
    await portalDb.$disconnect();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('stores encrypted credentials, renews one concurrent claim, and fences revoked tokens', async () => {
    const startedAt = new Date(Date.now() - 50 * day);
    await expect(getSmartBrewInstagramCredential()).resolves.toEqual({ token: 'test-old-static', managed: false });
    await saveSmartBrewInstagramCredential({ token: 'test-managed-initial', expiresAt: new Date(Date.now() + 10 * day), subjectId, authorizedAt: startedAt });
    const fetchMock = vi.fn().mockImplementation(async () => Response.json({ access_token: 'test-managed-renewed', expires_in: 60 * day / 1000 }));
    vi.stubGlobal('fetch', fetchMock);
    const results = await Promise.all([refreshSmartBrewInstagramCredential(), refreshSmartBrewInstagramCredential()]);
    expect(results.filter(r => r === 'refreshed')).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(new URL(String(fetchMock.mock.calls[0][0])).hostname).toBe('graph.instagram.com');
    await expect(getSmartBrewInstagramCredential()).resolves.toEqual({ token: 'test-managed-renewed', managed: true });
    const row = await portalDb.smartBrewInstagramCredential.findUniqueOrThrow({ where: { id: 'smartbrew' } });
    expect(row.encryptedToken).not.toContain('test-managed-renewed');
    expect(row.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 59 * day);
    const revokedAt = new Date();
    await portalDb.$transaction(async tx => {
      const marker = await markInstagramAuthorizationRevoked(tx, subjectId, 'deauthorize', revokedAt);
      expect(await revokeSmartBrewInstagramCredential(tx, instagramSubjectHash(subjectId), marker)).toBe(1);
    });
    await expect(getSmartBrewInstagramCredential()).rejects.toThrow('Volvé a autorizar');
    await expect(refreshSmartBrewInstagramCredential()).resolves.toBe('revoked');
    await expect(saveSmartBrewInstagramCredential({ token: 'test-old-oauth', expiresAt: new Date(Date.now() + day), subjectId, authorizedAt: startedAt })).rejects.toThrow();
    const tombstone = await portalDb.smartBrewInstagramCredential.findUniqueOrThrow({ where: { id: 'smartbrew' } });
    expect(tombstone.encryptedToken).toBeNull();
    expect(tombstone.metaSubjectIdHash).toBeNull();
    expect(tombstone.accountId).toBeNull();
  });
});
