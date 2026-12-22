import { portalDb } from '@/lib/portal';
import { openToken, sealToken } from '@/lib/portal-crypto';
import { refreshInstagramAccessToken } from '@/lib/instagram-login';
import { enqueueInstagramAutomationEvent } from '@/lib/queue/instagram-automation';
import { refreshSmartBrewInstagramCredential } from '@/lib/smartbrew-instagram-credential';
import { maintainFlowRuns } from './flow-engine';
import { INSTAGRAM_LIVE_COMMENT_WINDOW_MS } from './instagram-automation-events';

const DAY = 24 * 60 * 60 * 1000;
const RETENTION_DAYS = 30;
const BATCH = 20;

export async function maintainInstagramAutomations(now = new Date()) {
  const smartBrewRefresh = await refreshSmartBrewInstagramCredential(now).catch(() => 'failed' as const);
  if (smartBrewRefresh === 'failed' || smartBrewRefresh === 'expired') {
    console.warn('[Instagram maintenance] SmartBrew credential', { status: smartBrewRefresh });
  } else {
    console.info('[Instagram maintenance] SmartBrew credential', { status: smartBrewRefresh });
  }
  await portalDb.smartBrewInstagramOAuthState.deleteMany({ where: { expiresAt: { lte: now } } });
  await portalDb.flowSignupLimit.deleteMany({ where: { windowEnd: { lte: now } } });
  await portalDb.flowSignup.deleteMany({ where: { expiresAt: { lte: now } } });
  const retentionCutoff = new Date(now.getTime() - RETENTION_DAYS * DAY);
  const staleClaim = new Date(now.getTime() - 10 * 60 * 1000);

  // A worker may have sent before losing its execution. Never retry a claimed send.
  const uncertain = await portalDb.instagramAutomationEvent.updateMany({
    where: { status: 'PROCESSING', updatedAt: { lt: staleClaim } },
    data: { status: 'UNCERTAIN', errorCode: 'stale_claim' },
  });
  const uncertainPublic = await portalDb.instagramAutomationEvent.updateMany({
    where: { status: 'SENT', publicReplyStatus: 'PENDING', updatedAt: { lt: staleClaim } },
    data: { publicReplyStatus: 'UNCERTAIN' },
  });
  const removed = await portalDb.instagramAutomationEvent.deleteMany({
    where: { createdAt: { lt: retentionCutoff } },
  });

  // Text and identities from superseded credentials respect the existing retention policy.
  await portalDb.flowInboxMessage.updateMany({ where: { status: 'PROCESSING', updatedAt: { lt: staleClaim } }, data: { status: 'UNCERTAIN' } });
  await portalDb.flowInboxMessage.deleteMany({ where: { createdAt: { lt: retentionCutoff } } });
  await portalDb.$executeRaw`DELETE FROM "FlowContact" c USING "InstagramConnection" i WHERE c."connectionId" = i."id" AND c."authorizationAt" <> i."authorizedAt" AND c."updatedAt" < ${retentionCutoff}`;
  await portalDb.$executeRaw`DELETE FROM "FlowContactSegment" s USING "InstagramConnection" i WHERE s."connectionId" = i."id" AND s."authorizationAt" <> i."authorizedAt"`;
  await portalDb.$executeRaw`DELETE FROM "FlowApiKey" k USING "InstagramConnection" i WHERE k."connectionId" = i."id" AND k."authorizationAt" <> i."authorizedAt"`;
  await maintainFlowRuns(now);
  await portalDb.flowLinkClickDay.deleteMany({ where: { day: { lt: retentionCutoff } } });
  await portalDb.$executeRaw`DELETE FROM "FlowTrackedLink" l USING "FlowAutomation" a, "InstagramConnection" i WHERE l."automationId" = a."id" AND a."connectionId" = i."id" AND l."authorizationAt" <> i."authorizedAt"`;

  const elapsed = await portalDb.instagramAutomationEvent.updateMany({
    where: { status: 'QUEUED', OR: [
      { kind: 'DM', occurredAt: { lte: new Date(now.getTime() - DAY) } },
      { kind: 'COMMENT', occurredAt: { lte: new Date(now.getTime() - 7 * DAY) } },
      { kind: 'LIVE_COMMENT', occurredAt: { lte: new Date(now.getTime() - INSTAGRAM_LIVE_COMMENT_WINDOW_MS) } },
    ] },
    data: { status: 'SKIPPED', errorCode: 'expired_window' },
  });

  const expired = await portalDb.instagramConnection.updateMany({
    where: {
      automationEnabled: true,
      OR: [
        { expiresAt: { lte: now } },
        { member: { disabled: true } },
        { member: { reviewExpiresAt: { lte: now } } },
        { member: { reviewExpiresAt: { not: null }, reviewTokenHash: null } },
      ],
    },
    data: { automationEnabled: false },
  });

  // Instagram Login produces 60-day tokens. Refresh well before expiration so the
  // current token is old enough to satisfy Meta's 24-hour requirement.
  // Unified Login uses a separate business integration token. Never send it
  // to the Instagram User-token refresh endpoint.
  const connections = await portalDb.instagramConnection.findMany({
    where: {
      loginType: 'INSTAGRAM',
      expiresAt: { gt: now, lte: new Date(now.getTime() + 14 * DAY) },
      member: { disabled: false, OR: [{ reviewExpiresAt: null }, { reviewExpiresAt: { gt: now }, reviewTokenHash: { not: null } }] },
    },
    select: { id: true, memberId: true, authorizedAt: true, encryptedToken: true },
    orderBy: { expiresAt: 'asc' },
    take: BATCH,
  });
  let refreshed = 0;
  let refreshFailed = 0;
  await Promise.all(connections.map(async connection => {
    try {
      const token = await refreshInstagramAccessToken(openToken(connection.encryptedToken, connection.memberId));
      const updated = await portalDb.instagramConnection.updateMany({
        where: { id: connection.id, memberId: connection.memberId, loginType: 'INSTAGRAM', authorizedAt: connection.authorizedAt, encryptedToken: connection.encryptedToken,
          member: { disabled: false, OR: [{ reviewExpiresAt: null }, { reviewExpiresAt: { gt: now }, reviewTokenHash: { not: null } }] } },
        data: { encryptedToken: sealToken(token.token, connection.memberId), expiresAt: token.expiresAt },
      });
      refreshed += updated.count;
    } catch {
      // Keep a still-valid token available. A failed refresh never grants access.
      refreshFailed++;
    }
  }));

  // Recover events whose initial queue publication failed or was interrupted.
  // A durable claim in the worker prevents duplicate sends on redispatch.
  const retryable = await portalDb.instagramAutomationEvent.findMany({
    where: { status: 'QUEUED', createdAt: { gte: retentionCutoff }, OR: [
      { kind: 'DM', occurredAt: { gt: new Date(now.getTime() - DAY) } },
      { kind: 'COMMENT', occurredAt: { gt: new Date(now.getTime() - 7 * DAY) } },
      { kind: 'LIVE_COMMENT', occurredAt: { gt: new Date(now.getTime() - INSTAGRAM_LIVE_COMMENT_WINDOW_MS) } },
    ] },
    select: { id: true }, orderBy: { createdAt: 'asc' }, take: BATCH,
  });
  let requeued = 0;
  let requeueFailed = 0;
  await Promise.all(retryable.map(async event => {
    try { await enqueueInstagramAutomationEvent(event.id); requeued++; }
    catch { requeueFailed++; }
  }));
  return { smartBrewRefresh, uncertain: uncertain.count, uncertainPublic: uncertainPublic.count, removed: removed.count, elapsed: elapsed.count, expired: expired.count, refreshed, refreshFailed, requeued, requeueFailed };
}
