import type { Prisma } from '@prisma/client';
import { portalDb } from './portal';
import { openToken, sealToken } from './portal-crypto';
import { refreshInstagramAccessToken } from './instagram-login';
import { guardInstagramOAuthCompletion } from './instagram-authorization-guard';
import { instagramSubjectHash } from './instagram-signed-request';

const credentialId = 'smartbrew';
const DAY = 86_400_000;
const REFRESH_WINDOW = 14 * DAY;
const REFRESH_LEASE = 2 * 60_000;

const reconnectMessage = 'Volvé a autorizar la cuenta de SmartBrew en Accesos a Instagram.';
const readFailedMessage = 'No se pudo consultar la autorización de Instagram de SmartBrew.';
const refreshFailedMessage = 'No se pudo renovar automáticamente la autorización de Instagram.';

export class SmartBrewInstagramCredentialError extends Error {}

function configuredAccount() {
  const accountId = process.env.INSTAGRAM_ACCOUNT_ID;
  return accountId && /^\d{1,32}$/.test(accountId) ? accountId : null;
}

function encryptionOwner(accountId: string) {
  return `smartbrew-instagram:${accountId}`;
}

export async function getSmartBrewInstagramCredential(): Promise<{ token: string; managed: boolean }> {
  const accountId = configuredAccount();
  if (!accountId) throw new SmartBrewInstagramCredentialError('Falta configurar la cuenta de Instagram de SmartBrew.');
  try {
    const record = await portalDb.smartBrewInstagramCredential.findUnique({ where: { id: credentialId } });
    if (!record) {
      const token = process.env.INSTAGRAM_ACCESS_TOKEN;
      if (token) return { token, managed: false };
    } else if (record.accountId === accountId && record.encryptedToken && record.expiresAt && record.expiresAt > new Date()) {
      return { token: openToken(record.encryptedToken, encryptionOwner(accountId)), managed: true };
    }
  } catch {
    throw new SmartBrewInstagramCredentialError(readFailedMessage);
  }
  throw new SmartBrewInstagramCredentialError(reconnectMessage);
}

export type SmartBrewInstagramStatus = {
  status: 'legacy' | 'unconfigured' | 'active' | 'expiring' | 'expired' | 'revoked';
  expiresAt: Date | null;
  lastRefreshAt: Date | null;
  lastRefreshError: string | null;
};

export async function getSmartBrewInstagramStatus(): Promise<SmartBrewInstagramStatus> {
  const record = await portalDb.smartBrewInstagramCredential.findUnique({
    where: { id: credentialId },
    select: { accountId: true, authorizedAt: true, expiresAt: true, lastRefreshAt: true, lastRefreshError: true },
  });
  const accountId = configuredAccount();
  const now = new Date();
  let status: SmartBrewInstagramStatus['status'];
  if (!record) status = accountId && process.env.INSTAGRAM_ACCESS_TOKEN ? 'legacy' : 'unconfigured';
  else if (!record.accountId || !record.authorizedAt || !record.expiresAt) status = 'revoked';
  else if (record.accountId !== accountId) status = 'unconfigured';
  else if (record.expiresAt <= now) status = 'expired';
  else if (record.expiresAt.getTime() <= now.getTime() + REFRESH_WINDOW) status = 'expiring';
  else status = 'active';
  return {
    status,
    expiresAt: record?.expiresAt ?? null,
    lastRefreshAt: record?.lastRefreshAt ?? null,
    lastRefreshError: record?.lastRefreshError ?? null,
  };
}

type AuthorizedCredential = { token: string; expiresAt: Date; subjectId: string; authorizedAt: Date };

/** The admin OAuth callback verifies the reserved account and all required scopes before calling this. */
export async function saveSmartBrewInstagramCredential({ token, expiresAt, subjectId, authorizedAt }: AuthorizedCredential) {
  const accountId = configuredAccount();
  if (!accountId || !token || token.length > 8192 || !Number.isFinite(expiresAt.getTime()) || expiresAt <= new Date() || !Number.isFinite(authorizedAt.getTime())) {
    throw new SmartBrewInstagramCredentialError('Autorización de SmartBrew inválida.');
  }
  const metaSubjectIdHash = instagramSubjectHash(subjectId);
  const encryptedToken = sealToken(token, encryptionOwner(accountId));
  await portalDb.$transaction(async tx => {
    // Use the same lock as signed Meta callbacks; the credential lock also
    // serializes authorization attempts for different app-scoped subjects.
    await guardInstagramOAuthCompletion(tx, subjectId, authorizedAt);
    const current = await tx.smartBrewInstagramCredential.upsert({
      where: { id: credentialId },
      create: { id: credentialId },
      update: { updatedAt: new Date() },
      select: { authorizedAt: true },
    });
    if (current.authorizedAt && current.authorizedAt >= authorizedAt) {
      throw new SmartBrewInstagramCredentialError('Ya existe una autorización de SmartBrew más reciente.');
    }
    await tx.smartBrewInstagramCredential.update({
      where: { id: credentialId },
      data: { accountId, metaSubjectIdHash, encryptedToken, expiresAt, authorizedAt, lastRefreshAt: null, lastRefreshError: null, refreshLeaseUntil: null },
    });
  });
}

/** Called in the signed Meta callback transaction after taking the subject guard. */
export async function revokeSmartBrewInstagramCredential(tx: Prisma.TransactionClient, metaSubjectIdHash: string, revokedAt: Date): Promise<number> {
  const result = await tx.smartBrewInstagramCredential.updateMany({
    where: { id: credentialId, metaSubjectIdHash, authorizedAt: { lte: revokedAt } },
    data: { accountId: null, metaSubjectIdHash: null, encryptedToken: null, expiresAt: null, authorizedAt: revokedAt, lastRefreshAt: null, lastRefreshError: null, refreshLeaseUntil: null },
  });
  return result.count;
}

export type SmartBrewInstagramRefreshResult = 'unconfigured' | 'legacy' | 'revoked' | 'expired' | 'not_due' | 'refreshed' | 'superseded' | 'failed';

export async function refreshSmartBrewInstagramCredential(now = new Date()): Promise<SmartBrewInstagramRefreshResult> {
  const record = await portalDb.smartBrewInstagramCredential.findUnique({ where: { id: credentialId } });
  const accountId = configuredAccount();
  if (!record) return accountId && process.env.INSTAGRAM_ACCESS_TOKEN ? 'legacy' : 'unconfigured';
  if (!record.accountId || !record.encryptedToken || !record.expiresAt || !record.authorizedAt) return 'revoked';
  if (record.accountId !== accountId) return 'unconfigured';
  if (record.expiresAt <= now) return 'expired';
  if (record.expiresAt.getTime() > now.getTime() + REFRESH_WINDOW) return 'not_due';
  if ((record.lastRefreshAt ?? record.authorizedAt).getTime() + DAY > now.getTime()) return 'not_due';

  const generation = { id: credentialId, accountId, authorizedAt: record.authorizedAt, encryptedToken: record.encryptedToken };
  const lease = new Date(now.getTime() + REFRESH_LEASE);
  const claimed = await portalDb.smartBrewInstagramCredential.updateMany({
    where: { ...generation, OR: [{ refreshLeaseUntil: null }, { refreshLeaseUntil: { lte: now } }] },
    data: { refreshLeaseUntil: lease },
  });
  if (!claimed.count) return 'superseded';

  let renewed: { token: string; expiresAt: Date };
  let encryptedToken: string;
  try {
    renewed = await refreshInstagramAccessToken(openToken(record.encryptedToken, encryptionOwner(accountId)));
    encryptedToken = sealToken(renewed.token, encryptionOwner(accountId));
  } catch {
    const failed = await portalDb.smartBrewInstagramCredential.updateMany({
      where: { ...generation, refreshLeaseUntil: lease },
      data: { lastRefreshError: refreshFailedMessage, refreshLeaseUntil: null },
    });
    return failed.count ? 'failed' : 'superseded';
  }
  // A reauthorization or deauthorization can complete while Meta is responding.
  // Compare the original encrypted token and lease before persisting the result.
  const updated = await portalDb.smartBrewInstagramCredential.updateMany({
    where: { ...generation, refreshLeaseUntil: lease },
    data: { encryptedToken, expiresAt: renewed.expiresAt, lastRefreshAt: now, lastRefreshError: null, refreshLeaseUntil: null },
  });
  return updated.count ? 'refreshed' : 'superseded';
}
