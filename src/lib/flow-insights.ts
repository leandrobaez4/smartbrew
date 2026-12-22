import { portalDb } from './portal';
import type { Prisma } from '@prisma/client';
const day = 86400_000;
export function comparePeriods(current: number, previous: number) {
  return previous === 0 ? null : Math.round(((current - previous) / previous) * 100);
}

export async function readFlowInsights(connectionId: string, authorizedAt: Date, period: 7 | 14 | 30, now: Date, db: Prisma.TransactionClient = portalDb) {
  const since = new Date(now.getTime() - period * day);
  const previousSince = new Date(since.getTime() - period * day);
  // Existing event and execution retention is 30 days. Comparing a 30-day
  // range with the preceding month would imply unavailable historical data.
  const previousAvailable = period <= 14 && authorizedAt <= previousSince;
  const scope = { connectionId, authorizationAt: authorizedAt };
  const window = (start: Date, end: Date) => ({ gte: start, lt: end });
  const [activeFlows, executionGroups, messages, newContacts, previousRuns, previousMessages, previousContacts, firstResponse, posts] = await Promise.all([
    db.flowAutomation.count({ where: { connectionId, enabled: true, archivedAt: null, publishedVersionId: { not: null } } }),
    db.flowRun.groupBy({ by: ['automationId'], where: { ...scope, createdAt: window(since, now) }, _count: { _all: true } }),
    db.flowStepRun.count({ where: { run: scope, status: 'SENT', createdAt: window(since, now) } }),
    db.flowContact.count({ where: { ...scope, createdAt: window(since, now) } }),
    previousAvailable ? db.flowRun.count({ where: { ...scope, createdAt: window(previousSince, since) } }) : null,
    previousAvailable ? db.flowStepRun.count({ where: { run: scope, status: 'SENT', createdAt: window(previousSince, since) } }) : null,
    previousAvailable ? db.flowContact.count({ where: { ...scope, createdAt: window(previousSince, since) } }) : null,
    // First accepted outbound DM following the first recorded inbound DM in the
    // selected period. This is a conversation-level estimate, not agent SLA.
    db.$queryRaw<Array<{ responding: number; seconds: number | null }>>`
      WITH inbound AS (
        SELECT c."id", min(m."occurredAt") AS first_at
        FROM "FlowContact" c JOIN "FlowInboxMessage" m ON m."contactId" = c."id"
        WHERE c."connectionId" = ${connectionId} AND c."authorizationAt" = (${authorizedAt}::timestamptz AT TIME ZONE 'UTC')
          AND m."direction" = 'IN' AND m."status" <> 'DELETED'
          AND m."occurredAt" >= (${since}::timestamptz AT TIME ZONE 'UTC') AND m."occurredAt" < (${now}::timestamptz AT TIME ZONE 'UTC')
        GROUP BY c."id"
      ), replies AS (
        SELECT i."id", i.first_at, min(m."occurredAt") AS reply_at
        FROM inbound i JOIN "FlowInboxMessage" m ON m."contactId" = i."id"
        WHERE m."direction" = 'OUT' AND m."status" = 'SENT' AND m."occurredAt" >= i.first_at
          AND m."occurredAt" < (${now}::timestamptz AT TIME ZONE 'UTC')
        GROUP BY i."id", i.first_at
      )
      SELECT count(*)::int AS responding, round(avg(extract(epoch FROM (reply_at - first_at))))::int AS seconds FROM replies
    `,
    db.instagramAutomationEvent.groupBy({ by: ['mediaId','status'], where: { ...scope, kind: 'COMMENT', mediaId: { not: null }, status: { not: 'DELETED' }, createdAt: window(since, now) }, _count: { _all: true } }),
  ]);
  const runs = executionGroups.reduce((sum, row) => sum + row._count._all, 0);
  const postMap = new Map<string, { id: string; comments: number; accepted: number }>();
  for (const row of posts) {
    if (!row.mediaId) continue;
    const current = postMap.get(row.mediaId) ?? { id: row.mediaId, comments: 0, accepted: 0 };
    current.comments += row._count._all;
    if (row.status === 'SENT') current.accepted += row._count._all;
    postMap.set(row.mediaId, current);
  }
  return { activeFlows, executingFlows: executionGroups.length, runs, messages, newContacts, previousAvailable, previousRuns, previousMessages, previousContacts, firstResponse: firstResponse[0] ?? { responding: 0, seconds: null }, posts: [...postMap.values()].sort((a, b) => b.accepted - a.accepted || b.comments - a.comments).slice(0, 20) };
}
