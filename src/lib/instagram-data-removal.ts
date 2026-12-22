import { portalDb } from '@/lib/portal';
import { markInstagramAuthorizationRevoked } from './instagram-authorization-guard';
import { createInstagramDeletionConfirmationCode, instagramSubjectHash } from './instagram-signed-request';
import { revokeSmartBrewInstagramCredential } from './smartbrew-instagram-credential';

export type InstagramDataRemovalMode = 'deauthorize' | 'delete';

type CallbackContext = {
  issuedAt: Date;
  requestHash: string;
};

export async function removeInstagramData(
  metaSubjectId: string,
  mode: InstagramDataRemovalMode,
  context: CallbackContext,
) {
  if (!/^\d{1,32}$/.test(metaSubjectId)) throw new Error('Invalid Instagram subject ID');
  if (!Number.isFinite(context.issuedAt.getTime())) throw new Error('Invalid callback timestamp');
  if (!/^[a-f0-9]{64}$/.test(context.requestHash)) throw new Error('Invalid callback hash');

  const metaSubjectIdHash = instagramSubjectHash(metaSubjectId);
  const proposedConfirmationCode = mode === 'delete' ? createInstagramDeletionConfirmationCode() : null;

  return portalDb.$transaction(async (tx) => {
    const now = new Date();
    const receipt = mode === 'delete'
      ? await tx.instagramDataDeletionReceipt.upsert({
        where: { requestHash: context.requestHash },
        create: {
          requestHash: context.requestHash,
          confirmationCode: proposedConfirmationCode!,
          updatedAt: now,
        },
        update: { updatedAt: now },
        select: { confirmationCode: true, matchedData: true, completedAt: true },
      })
      : null;

    // INSERT ... ON CONFLICT locks a duplicate receipt until the first request
    // commits, so a Meta retry returns the original result without deleting a
    // later reauthorization.
    if (receipt?.completedAt) {
      return {
        matched: Boolean(receipt.matchedData),
        confirmationCode: receipt.confirmationCode,
        replayed: true,
      };
    }

    const revokedAt = await markInstagramAuthorizationRevoked(
      tx,
      metaSubjectId,
      mode,
      context.issuedAt,
    );
    const revokedSmartBrew = await revokeSmartBrewInstagramCredential(tx, metaSubjectIdHash, revokedAt);
    const initialConnection = await tx.instagramConnection.findUnique({
      where: { metaSubjectIdHash },
      select: { memberId: true, authorizedAt: true },
    });
    const initialReviews = mode === 'delete'
      ? await tx.reviewPublication.findMany({
        where: { metaSubjectIdHash },
        select: { memberId: true, authorizationStartedAt: true },
      })
      : [];

    // Serialize callbacks for different Instagram subjects that happen to use
    // the same portal member. OAuth completion locks this row too. Incrementing
    // by zero is a deliberate no-op UPDATE that takes the PostgreSQL row lock.
    const candidateMemberIds = [...new Set([
      ...(initialConnection ? [initialConnection.memberId] : []),
      ...initialReviews.map(review => review.memberId),
    ])].sort();
    for (const memberId of candidateMemberIds) {
      await tx.portalMember.updateMany({
        where: { id: memberId },
        data: { loginAttempts: { increment: 0 } },
      });
    }

    // Re-read after taking the member locks: a different-account OAuth may have
    // completed while this callback was waiting.
    const connection = await tx.instagramConnection.findUnique({
      where: { metaSubjectIdHash },
      select: { id: true, memberId: true, authorizedAt: true, loginType: true, legacyAuthorizationEndedAt: true },
    });
    const reviewPublications = mode === 'delete'
      ? await tx.reviewPublication.findMany({
        where: { metaSubjectIdHash },
        select: { memberId: true, authorizationStartedAt: true },
      })
      : [];

    // A valid callback can be retried long after the user deliberately grants
    // access again. Only remove data from an authorization no newer than the
    // signed Meta event.
    const removableConnection = connection && connection.loginType !== 'UNIFIED' && connection.authorizedAt <= revokedAt ? connection : null;
    const removableReviews = reviewPublications.filter(
      review => review.authorizationStartedAt <= revokedAt,
    );
    const affectedMemberIds = [...new Set([
      ...(removableConnection ? [removableConnection.memberId] : []),
      ...removableReviews.map(review => review.memberId),
    ])].sort();

    if (mode === 'delete') {
      await tx.reviewPublication.deleteMany({
        where: {
          metaSubjectIdHash,
          authorizationStartedAt: { lte: revokedAt },
        },
      });
    }
    if (removableConnection) {
      await tx.instagramConnection.deleteMany({
        where: { metaSubjectIdHash, authorizedAt: { lte: revokedAt } },
      });
    }
    // Reauthorizing the same account preserves its activity history. A delayed
    // deletion request must still remove prior generations' data while leaving
    // the newer authorization and its own events intact.
    const historicalScope = connection && !removableConnection && (connection.loginType !== 'UNIFIED' || connection.legacyAuthorizationEndedAt)
      ? { connectionId: connection.id, authorizationAt: { lte: revokedAt, ...(connection.legacyAuthorizationEndedAt ? { lt: connection.legacyAuthorizationEndedAt } : {}) } }
      : null;
    const removedHistoricalEvents = mode === 'delete' && historicalScope
      ? await tx.instagramAutomationEvent.deleteMany({ where: historicalScope })
      : { count: 0 };

    const removedHistoricalContacts = mode === 'delete' && historicalScope
      ? await tx.flowContact.deleteMany({ where: historicalScope })
      : { count: 0 };
    const removedHistoricalRuns = mode === 'delete' && historicalScope
      ? await tx.flowRun.deleteMany({ where: historicalScope })
      : { count: 0 };

    const removedHistoricalLinks = mode === 'delete' && historicalScope
      ? await tx.flowTrackedLink.deleteMany({ where: { automation: { connectionId: historicalScope.connectionId }, authorizationAt: historicalScope.authorizationAt } })
      : { count: 0 };

    const removedHistoricalSegments = mode === 'delete' && historicalScope
      ? await tx.flowContactSegment.deleteMany({ where: historicalScope })
      : { count: 0 };

    const removedHistoricalKeys = mode === 'delete' && historicalScope
      ? await tx.flowApiKey.deleteMany({ where: historicalScope })
      : { count: 0 };

    for (const memberId of affectedMemberIds) {
      const currentConnection = await tx.instagramConnection.findUnique({
        where: { memberId },
        select: { id: true },
      });
      // A callback for account A must not kill a completed, newer connection to
      // account B that belongs to the same portal member.
      if (currentConnection) continue;
      await tx.portalSession.deleteMany({ where: { memberId } });
      if (mode === 'delete') {
        await tx.portalMember.updateMany({
          where: { id: memberId, reviewExpiresAt: { not: null } },
          data: { disabled: true, reviewTokenHash: null, inviteHash: null },
        });
      }
    }

    const matched = Boolean(revokedSmartBrew || removableConnection || removableReviews.length || removedHistoricalEvents.count || removedHistoricalContacts.count || removedHistoricalRuns.count || removedHistoricalLinks.count || removedHistoricalSegments.count || removedHistoricalKeys.count);
    if (receipt) {
      await tx.instagramDataDeletionReceipt.update({
        where: { requestHash: context.requestHash },
        data: { matchedData: matched, completedAt: now, updatedAt: now },
      });
    }
    return {
      matched,
      confirmationCode: receipt?.confirmationCode || null,
      replayed: false,
    };
  });
}

export async function getInstagramDataDeletionReceipt(code: string | null) {
  if (!code || !/^[a-f0-9]{64}$/i.test(code)) return null;
  return portalDb.instagramDataDeletionReceipt.findUnique({
    where: { confirmationCode: code.toLowerCase() },
    select: { completedAt: true },
  });
}

// Unified Login grants are business integration system-user credentials. A
// signed Meta-app callback can identify that user or the Instagram account.
// Process every matching workspace and preserve a newer authorization.
export async function removeUnifiedInstagramData(metaSubjectId: string, mode: InstagramDataRemovalMode, context: CallbackContext) {
  if (!/^\d{1,32}$/.test(metaSubjectId) || !Number.isFinite(context.issuedAt.getTime()) || !/^[a-f0-9]{64}$/.test(context.requestHash)) throw Error('Invalid callback');
  const subjectHash = instagramSubjectHash(metaSubjectId);
  const match = { loginType: 'UNIFIED', OR: [{ unifiedSubjectIdHash: subjectHash }, { instagramId: metaSubjectId }] };
  return portalDb.$transaction(async tx => {
    const now = new Date();
    const receipt = mode === 'delete' ? await tx.instagramDataDeletionReceipt.upsert({
      where: { requestHash: context.requestHash },
      create: { requestHash: context.requestHash, confirmationCode: createInstagramDeletionConfirmationCode(), updatedAt: now },
      update: { updatedAt: now },
      select: { confirmationCode: true, matchedData: true, completedAt: true },
    }) : null;
    if (receipt?.completedAt) return { matched: Boolean(receipt.matchedData), confirmationCode: receipt.confirmationCode, replayed: true };
    const revokedAt = await markInstagramAuthorizationRevoked(tx, metaSubjectId, mode, context.issuedAt);
    const initial = await tx.instagramConnection.findMany({ where: match, select: { memberId: true }, orderBy: { memberId: 'asc' } });
    for (const { memberId } of initial) {
      await tx.portalMember.updateMany({ where: { id: memberId }, data: { loginAttempts: { increment: 0 } } });
    }
    const connections = await tx.instagramConnection.findMany({ where: { ...match, memberId: { in: initial.map(row => row.memberId) } }, select: { id: true, memberId: true, authorizedAt: true, legacyAuthorizationEndedAt: true } });
    let matched = false;
    for (const connection of connections) {
      if (connection.authorizedAt <= revokedAt) {
        const removed = await tx.instagramConnection.deleteMany({ where: { ...match, id: connection.id, authorizedAt: { lte: revokedAt } } });
        if (removed.count) {
          matched = true;
          await tx.portalSession.deleteMany({ where: { memberId: connection.memberId } });
        }
        continue;
      }
      if (mode !== 'delete') continue;
      const authorizationAt = { lte: revokedAt, ...(connection.legacyAuthorizationEndedAt ? { gte: connection.legacyAuthorizationEndedAt } : {}) };
      const where = { connectionId: connection.id, authorizationAt };
      const removed = await Promise.all([
        tx.instagramAutomationEvent.deleteMany({ where }), tx.flowContact.deleteMany({ where }),
        tx.flowRun.deleteMany({ where }), tx.flowTrackedLink.deleteMany({ where: { automation: { connectionId: connection.id }, authorizationAt } }),
        tx.flowContactSegment.deleteMany({ where }), tx.flowApiKey.deleteMany({ where }),
      ]);
      matched ||= removed.some(row => row.count > 0);
    }
    if (receipt) await tx.instagramDataDeletionReceipt.update({ where: { requestHash: context.requestHash }, data: { matchedData: matched, completedAt: now, updatedAt: now } });
    return { matched, confirmationCode: receipt?.confirmationCode ?? null, replayed: false };
  });
}
