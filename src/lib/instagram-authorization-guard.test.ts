import type { Prisma } from '@prisma/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  guardInstagramOAuthCompletion,
  InstagramAuthorizationRevokedError,
  markInstagramAuthorizationRevoked,
} from './instagram-authorization-guard';

const upsert = vi.fn();
const update = vi.fn();
const tx = { instagramAuthorizationGuard: { upsert, update } } as unknown as Prisma.TransactionClient;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('INSTAGRAM_OAUTH_CLIENT_SECRET', 'instagram-secret');
  vi.stubEnv('INSTAGRAM_TOKEN_ENCRYPTION_KEY', 'a'.repeat(64));
  update.mockResolvedValue({});
});
afterEach(() => vi.unstubAllEnvs());

it('marks a revocation on an anonymized, deterministic subject key', async () => {
  const issuedAt = new Date('2026-11-13T12:00:00.000Z');
  upsert.mockResolvedValue({ revokedAt: new Date('2026-11-13T12:00:00.999Z'), reason: 'delete' });
  await markInstagramAuthorizationRevoked(tx, '17841400000000000', 'delete', issuedAt);
  expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
    where: { metaSubjectIdHash: expect.stringMatching(/^[a-f0-9]{64}$/) },
    create: expect.objectContaining({ reason: 'delete', revokedAt: new Date('2026-11-13T12:00:00.999Z') }),
    update: expect.not.objectContaining({ revokedAt: expect.anything() }),
  }));
  expect(JSON.stringify(upsert.mock.calls[0][0])).not.toContain('17841400000000000');
  expect(update).not.toHaveBeenCalled();
});

it('never moves the revocation high-water mark backward', async () => {
  upsert.mockResolvedValue({ revokedAt: new Date('2026-11-13T12:05:00.999Z'), reason: 'delete' });
  await markInstagramAuthorizationRevoked(
    tx,
    '17841400000000000',
    'deauthorize',
    new Date('2026-11-13T12:00:00Z'),
  );
  expect(update).not.toHaveBeenCalled();
});

it('blocks an OAuth completion when revocation happened after that flow started', async () => {
  upsert.mockResolvedValue({ revokedAt: new Date('2026-11-13T12:01:00Z') });
  await expect(guardInstagramOAuthCompletion(
    tx,
    '17841400000000000',
    new Date('2026-11-13T12:00:00Z'),
  )).rejects.toBeInstanceOf(InstagramAuthorizationRevokedError);
});

it('allows a deliberate OAuth flow started after an older revocation', async () => {
  upsert.mockResolvedValue({ revokedAt: new Date('2026-11-13T11:59:00Z') });
  await expect(guardInstagramOAuthCompletion(
    tx,
    '17841400000000000',
    new Date('2026-11-13T12:00:00Z'),
  )).resolves.toBeUndefined();
  expect(update).not.toHaveBeenCalled();
});

it('keeps the marker so an older callback still fails after a newer OAuth succeeds', async () => {
  const revokedAt = new Date('2026-11-13T12:01:00Z');
  upsert.mockResolvedValue({ revokedAt });
  await expect(guardInstagramOAuthCompletion(
    tx,
    '17841400000000000',
    new Date('2026-11-13T12:02:00Z'),
  )).resolves.toBeUndefined();
  await expect(guardInstagramOAuthCompletion(
    tx,
    '17841400000000000',
    new Date('2026-11-13T12:00:00Z'),
  )).rejects.toBeInstanceOf(InstagramAuthorizationRevokedError);
});

it('allows the first authorization while creating the serialization row', async () => {
  upsert.mockResolvedValue({ revokedAt: null });
  await expect(guardInstagramOAuthCompletion(tx, '17841400000000000', new Date())).resolves.toBeUndefined();
  expect(update).not.toHaveBeenCalled();
});
