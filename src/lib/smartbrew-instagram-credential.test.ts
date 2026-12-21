import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Prisma } from '@prisma/client';

const m = vi.hoisted(() => ({
  findUnique: vi.fn(), upsert: vi.fn(), update: vi.fn(), updateMany: vi.fn(),
  guard: vi.fn(), refresh: vi.fn(),
}));
vi.mock('./portal', () => {
  const db = { smartBrewInstagramCredential: {
    findUnique: m.findUnique, upsert: m.upsert, update: m.update, updateMany: m.updateMany,
  } };
  return { portalDb: { ...db, $transaction: async (run: (tx: typeof db) => unknown) => run(db) } };
});
vi.mock('./instagram-authorization-guard', () => ({ guardInstagramOAuthCompletion: m.guard }));
vi.mock('./instagram-login', () => ({ refreshInstagramAccessToken: m.refresh }));

import { openToken, sealToken } from './portal-crypto';
import { instagramSubjectHash } from './instagram-signed-request';
import {
  getSmartBrewInstagramCredential, getSmartBrewInstagramStatus, refreshSmartBrewInstagramCredential,
  revokeSmartBrewInstagramCredential, saveSmartBrewInstagramCredential, SmartBrewInstagramCredentialError,
} from './smartbrew-instagram-credential';

const accountId = '17841400000000000';
const subjectId = '111222333';
const owner = `smartbrew-instagram:${accountId}`;
const day = 86_400_000;
const now = new Date('2026-12-21T12:00:00Z');
const auth = new Date(now.getTime() - 50 * day);
const expiry = new Date(now.getTime() + 10 * day);

function record() {
  return { id: 'smartbrew', accountId, metaSubjectIdHash: instagramSubjectHash(subjectId), encryptedToken: sealToken('managed-token', owner), authorizedAt: auth, expiresAt: expiry, lastRefreshAt: null, lastRefreshError: null, refreshLeaseUntil: null };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.stubEnv('INSTAGRAM_ACCOUNT_ID', accountId);
  vi.stubEnv('INSTAGRAM_ACCESS_TOKEN', 'legacy-token');
  vi.stubEnv('INSTAGRAM_TOKEN_ENCRYPTION_KEY', 'a'.repeat(64));
  m.findUnique.mockResolvedValue(null);
  m.updateMany.mockResolvedValue({ count: 1 });
  m.upsert.mockResolvedValue({ authorizedAt: null });
});
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

it('preserves the previous token only until the first managed authorization', async () => {
  await expect(getSmartBrewInstagramCredential()).resolves.toEqual({ token: 'legacy-token', managed: false });
  m.findUnique.mockResolvedValue(record());
  await expect(getSmartBrewInstagramCredential()).resolves.toEqual({ token: 'managed-token', managed: true });
  m.findUnique.mockResolvedValue({ ...record(), encryptedToken: null, accountId: null, expiresAt: null });
  await expect(getSmartBrewInstagramCredential()).rejects.toThrow(SmartBrewInstagramCredentialError);
});

it('never uses the old token after expiry, an account mismatch or a database error', async () => {
  m.findUnique.mockResolvedValue({ ...record(), expiresAt: now });
  await expect(getSmartBrewInstagramCredential()).rejects.toThrow(SmartBrewInstagramCredentialError);
  m.findUnique.mockResolvedValue({ ...record(), accountId: '999' });
  await expect(getSmartBrewInstagramCredential()).rejects.toThrow(SmartBrewInstagramCredentialError);
  m.findUnique.mockRejectedValue(new Error('db error with credentials'));
  await expect(getSmartBrewInstagramCredential()).rejects.toThrow('No se pudo consultar la autorización');
});

it('exposes expiration and status without retrieving ciphertext', async () => {
  m.findUnique.mockResolvedValue(record());
  await expect(getSmartBrewInstagramStatus()).resolves.toEqual({ status: 'expiring', expiresAt: expiry, lastRefreshAt: null, lastRefreshError: null });
  expect(m.findUnique).toHaveBeenCalledWith({ where: { id: 'smartbrew' }, select: { accountId: true, authorizedAt: true, expiresAt: true, lastRefreshAt: true, lastRefreshError: true } });
});

it('encrypts the authorized token and serializes completion with revocation', async () => {
  await saveSmartBrewInstagramCredential({ token: 'new-token', expiresAt: expiry, subjectId, authorizedAt: auth });
  expect(m.guard).toHaveBeenCalledWith(expect.anything(), subjectId, auth);
  const data = m.update.mock.calls[0][0].data;
  expect(data.accountId).toBe(accountId);
  expect(data.metaSubjectIdHash).toBe(instagramSubjectHash(subjectId));
  expect(data.encryptedToken).not.toContain('new-token');
  expect(openToken(data.encryptedToken, owner)).toBe('new-token');
  expect(() => openToken(data.encryptedToken, 'other-account')).toThrow();
  expect(data.expiresAt).toBe(expiry);
});

it('cannot overwrite a newer generation or a revoked authorization', async () => {
  m.upsert.mockResolvedValue({ authorizedAt: now });
  await expect(saveSmartBrewInstagramCredential({ token: 'stale-token', expiresAt: expiry, subjectId, authorizedAt: auth })).rejects.toThrow('más reciente');
  expect(m.update).not.toHaveBeenCalled();
  m.guard.mockRejectedValue(new Error('revoked while authorizing'));
  await expect(saveSmartBrewInstagramCredential({ token: 'stale-token', expiresAt: expiry, subjectId, authorizedAt: auth })).rejects.toThrow('revoked while authorizing');
  expect(m.update).not.toHaveBeenCalled();
});

it('refreshes an unexpired token within the renewal window and commits only the claimed generation', async () => {
  const current = record();
  const freshExpiry = new Date(now.getTime() + 60 * day);
  m.findUnique.mockResolvedValue(current);
  m.refresh.mockResolvedValue({ token: 'fresh-token', expiresAt: freshExpiry });
  await expect(refreshSmartBrewInstagramCredential(now)).resolves.toBe('refreshed');
  expect(m.refresh).toHaveBeenCalledExactlyOnceWith('managed-token');
  const [claim, save] = m.updateMany.mock.calls.map(([arg]) => arg);
  expect(claim.where).toMatchObject({ encryptedToken: current.encryptedToken, authorizedAt: auth, accountId });
  expect(claim.where.OR).toEqual([{ refreshLeaseUntil: null }, { refreshLeaseUntil: { lte: now } }]);
  expect(save.where).toMatchObject({ encryptedToken: current.encryptedToken, authorizedAt: auth, accountId, refreshLeaseUntil: claim.data.refreshLeaseUntil });
  expect(save.data).toMatchObject({ expiresAt: freshExpiry, lastRefreshAt: now, lastRefreshError: null, refreshLeaseUntil: null });
  expect(openToken(save.data.encryptedToken, owner)).toBe('fresh-token');
});

it('skips refresh if healthy, expired, revoked, under 24 hours old or leased by another worker', async () => {
  m.findUnique.mockResolvedValue({ ...record(), expiresAt: new Date(now.getTime() + 60 * day) });
  await expect(refreshSmartBrewInstagramCredential(now)).resolves.toBe('not_due');
  m.findUnique.mockResolvedValue({ ...record(), expiresAt: now });
  await expect(refreshSmartBrewInstagramCredential(now)).resolves.toBe('expired');
  m.findUnique.mockResolvedValue({ ...record(), encryptedToken: null });
  await expect(refreshSmartBrewInstagramCredential(now)).resolves.toBe('revoked');
  m.findUnique.mockResolvedValue({ ...record(), authorizedAt: now });
  await expect(refreshSmartBrewInstagramCredential(now)).resolves.toBe('not_due');
  m.findUnique.mockResolvedValue(record());
  m.updateMany.mockResolvedValue({ count: 0 });
  await expect(refreshSmartBrewInstagramCredential(now)).resolves.toBe('superseded');
  expect(m.refresh).not.toHaveBeenCalled();
});

it('keeps a still-valid token on refresh failure and persists only a sanitized error', async () => {
  m.findUnique.mockResolvedValue(record());
  m.refresh.mockRejectedValue(new Error('provider returned secret token'));
  await expect(refreshSmartBrewInstagramCredential(now)).resolves.toBe('failed');
  const update = m.updateMany.mock.calls[1][0].data;
  expect(update.lastRefreshError).toBe('No se pudo renovar automáticamente la autorización de Instagram.');
  expect(update.refreshLeaseUntil).toBeNull();
  expect(update.encryptedToken).toBeUndefined();
  expect(update.expiresAt).toBeUndefined();
});

it('never resurrects a credential changed or revoked during the refresh', async () => {
  m.findUnique.mockResolvedValue(record());
  m.refresh.mockResolvedValue({ token: 'fresh-token', expiresAt: expiry });
  m.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
  await expect(refreshSmartBrewInstagramCredential(now)).resolves.toBe('superseded');
});

it('deletes only matching older credential data and preserves a tombstone', async () => {
  const subjectHash = instagramSubjectHash(subjectId);
  const tx = { smartBrewInstagramCredential: { updateMany: m.updateMany } } as unknown as Prisma.TransactionClient;
  await expect(revokeSmartBrewInstagramCredential(tx, subjectHash, now)).resolves.toBe(1);
  expect(m.updateMany).toHaveBeenCalledWith({
    where: { id: 'smartbrew', metaSubjectIdHash: subjectHash, authorizedAt: { lte: now } },
    data: { accountId: null, metaSubjectIdHash: null, encryptedToken: null, expiresAt: null, authorizedAt: now, lastRefreshAt: null, lastRefreshError: null, refreshLeaseUntil: null },
  });
});
