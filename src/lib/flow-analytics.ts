import { portalDb } from './portal';
import { clickDay } from './flow-link-tracking';
import type { Prisma } from '@prisma/client';

export function flowAnalyticsPeriod(value: unknown) {
  return value === '7' ? 7 : value === '14' ? 14 : 30;
}

export async function readFlowAnalytics(connectionId: string, authorizedAt: Date, period: 7 | 14 | 30, now: Date, db: Prisma.TransactionClient = portalDb, currentGenerationOnly = false) {
  const since = new Date(now.getTime() - period * 86400000);
  const eventWhere = { connectionId, createdAt: { gte: since, lte: now }, ...(currentGenerationOnly ? { authorizationAt: authorizedAt } : {}) };
  const contactWhere = { connectionId, authorizationAt: authorizedAt };
  const inboxWhere = { contact: contactWhere, createdAt: { gte: since, lte: now } };
  // Link counters use complete UTC calendar days, including the current day.
  const clickSince = clickDay(new Date(now.getTime() - (period - 1) * 86400000));
  const [events, contactGroups, inbox, runs, automations, media, leads, trackedLinks] = await Promise.all([
    db.instagramAutomationEvent.groupBy({ by: ['kind', 'status'], where: eventWhere, _count: { _all: true } }),
    db.flowContact.groupBy({ by: ['status', 'automationPaused'], where: contactWhere, _count: { _all: true } }),
    db.flowInboxMessage.groupBy({ by: ['direction', 'origin', 'status'], where: inboxWhere, _count: { _all: true } }),
    db.flowRun.groupBy({ by: ['automationId', 'status'], where: eventWhere, _count: { _all: true } }),
    db.flowAutomation.findMany({ where: { connectionId }, select: { id: true, title: true }, orderBy: { createdAt: 'desc' } }),
    db.instagramAutomationEvent.groupBy({ by: ['mediaId'], where: { ...eventWhere, kind: 'COMMENT', status: { not: 'DELETED' }, mediaId: { not: null } }, _count: { _all: true }, orderBy: { _count: { mediaId: 'desc' } }, take: 20 }),
    // Count syntactically valid, explicitly captured CRM facts. This is a
    // database aggregate, avoiding loading email addresses or phone numbers.
    db.$queryRaw<Array<{ emails: number; phones: number }>>`
      SELECT
        COUNT(*) FILTER (WHERE jsonb_typeof("fields"->'email') = 'string' AND btrim("fields"->>'email') ~ '^[^[:space:]@]+@[^[:space:]@]+\\.[^[:space:]@]+$')::int AS emails,
        COUNT(*) FILTER (WHERE jsonb_typeof("fields"->'phone') = 'string' AND btrim("fields"->>'phone') ~ '^\\+?[[:digit:] ().-]+$' AND length(regexp_replace("fields"->>'phone', '[^[:digit:]]', '', 'g')) BETWEEN 7 AND 15)::int AS phones
      FROM "FlowContact" WHERE "connectionId" = ${connectionId} AND "authorizationAt" = (${authorizedAt}::timestamptz AT TIME ZONE 'UTC')
    `,
    db.flowTrackedLink.findMany({ where: { authorizationAt: authorizedAt, automation: { connectionId } }, select: { id: true, automationId: true, destination: true, clicks: { where: { day: { gte: clickSince, lte: clickDay(now) } }, select: { count: true } } } }),
  ]);
  const sum = <T extends { _count: { _all: number } }>(rows: T[], included: (row: T) => boolean = () => true) => rows.reduce((total, row) => total + (included(row) ? row._count._all : 0), 0);
  const links = trackedLinks.map(link => {
    // Avoid exposing query parameters, fragment contents or credentials in the
    // dashboard/export. The configured domain alone identifies the destination.
    let destination = 'Destino';
    try { destination = new URL(link.destination).hostname; } catch { /* old malformed record */ }
    return { id: link.id, automationId: link.automationId, destination, count: link.clicks.reduce((total, day) => total + day.count, 0) };
  }).sort((a, b) => b.count - a.count);
  const metrics = {
    clicks: links.reduce((total, link) => total + link.count, 0),
    events: sum(events, row => row.status !== 'DELETED'), accepted: sum(events, row => row.status === 'SENT'), failed: sum(events, row => row.status === 'FAILED'), uncertain: sum(events, row => row.status === 'UNCERTAIN'),
    runs: sum(runs), contacts: sum(contactGroups), open: sum(contactGroups, row => row.status === 'OPEN'), paused: sum(contactGroups, row => row.automationPaused),
    emails: leads[0]?.emails ?? 0, phones: leads[0]?.phones ?? 0,
    inbound: sum(inbox, row => row.direction === 'IN' && row.status !== 'DELETED'), outbound: sum(inbox, row => row.direction === 'OUT' && row.status === 'SENT'),
    human: sum(inbox, row => row.direction === 'OUT' && row.origin === 'HUMAN' && row.status === 'SENT'),
  };
  return { period, since, now, clickSince, metrics, events, contactGroups, inbox, runs, automations, media, links };
}
