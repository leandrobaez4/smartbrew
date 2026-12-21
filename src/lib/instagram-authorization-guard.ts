import type { Prisma } from '@prisma/client';
import { instagramSubjectHash } from './instagram-signed-request';

export class InstagramAuthorizationRevokedError extends Error {
  constructor() {
    super('Instagram authorization was revoked after this OAuth flow started');
  }
}

export async function markInstagramAuthorizationRevoked(
  tx: Prisma.TransactionClient,
  metaSubjectId: string,
  reason: 'deauthorize' | 'delete',
  issuedAt: Date,
) {
  const metaSubjectIdHash = instagramSubjectHash(metaSubjectId);
  const now = new Date();
  // Meta timestamps have one-second precision. Treat the whole second as
  // revoked so an OAuth flow started in that same second cannot win a race.
  const revokedAt = new Date(issuedAt.getTime() + 999);
  const current = await tx.instagramAuthorizationGuard.upsert({
    where: { metaSubjectIdHash },
    create: { metaSubjectIdHash, revokedAt, reason, updatedAt: now },
    update: { updatedAt: now },
    select: { revokedAt: true, reason: true },
  });
  // Keep a monotonic high-water mark. Replaying an older, valid Meta callback
  // must never move the marker forward to receipt time or backward in time.
  if (!current.revokedAt || current.revokedAt < revokedAt || (
    current.revokedAt.getTime() === revokedAt.getTime()
    && reason === 'delete'
    && current.reason !== 'delete'
  )) {
    await tx.instagramAuthorizationGuard.update({
      where: { metaSubjectIdHash },
      data: { revokedAt, reason, updatedAt: now },
    });
  }
  return revokedAt;
}

export async function guardInstagramOAuthCompletion(
  tx: Prisma.TransactionClient,
  metaSubjectId: string,
  oauthStartedAt: Date,
) {
  const metaSubjectIdHash = instagramSubjectHash(metaSubjectId);
  const now = new Date();
  // The upsert takes a row lock until the surrounding transaction commits. The
  // same row is updated by revocation/deletion, serializing both outcomes.
  const guard = await tx.instagramAuthorizationGuard.upsert({
    where: { metaSubjectIdHash },
    create: { metaSubjectIdHash, updatedAt: now },
    update: { updatedAt: now },
    select: { revokedAt: true },
  });
  if (guard.revokedAt && guard.revokedAt >= oauthStartedAt) {
    throw new InstagramAuthorizationRevokedError();
  }
}
