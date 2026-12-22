import type { Prisma } from '@prisma/client';

export async function hasPendingNextPost(tx: Prisma.TransactionClient, connectionId: string, exceptId?: string) {
  return Boolean(await tx.flowAutomation.findFirst({ where: { connectionId, enabled: true, archivedAt: null, nextMediaId: null, ...(exceptId ? { id: { not: exceptId } } : {}), publishedVersion: { is: { graph: { path: ['trigger', 'nextPost'], equals: true } } } }, select: { id: true } }));
}

/** Called inside the workspace owner lock shared by the dispatcher. */
export async function cancelPendingAutomationRuns(tx: Prisma.TransactionClient, automationId: string) {
  const pending = await tx.flowRun.findMany({ where: { automationId, status: { in: ['READY', 'DELAYED', 'WAITING'] } }, select: { id: true, currentEventId: true } });
  if (!pending.length) return;
  const runIds = pending.map(run => run.id);
  await tx.flowStepRun.updateMany({ where: { runId: { in: runIds }, status: 'WAITING' }, data: { status: 'CANCELLED', errorCode: 'automation_paused' } });
  await tx.flowRun.updateMany({ where: { id: { in: runIds } }, data: { status: 'CANCELLED', currentNode: null, lastText: null, dueAt: null } });
  const eventIds = pending.map(run => run.currentEventId);
  await tx.instagramAutomationEvent.updateMany({ where: { id: { in: eventIds }, status: 'PROCESSING', kind: 'LIVE_COMMENT' }, data: { status: 'SKIPPED', errorCode: 'automation_paused' } });
  await tx.instagramAutomationEvent.updateMany({ where: { id: { in: eventIds }, status: 'PROCESSING', kind: { not: 'LIVE_COMMENT' } }, data: { status: 'RECEIVED', errorCode: 'automation_paused' } });
}

export async function setAutomationArchived(tx: Prisma.TransactionClient, connectionId: string, id: string, archive: boolean, expected: string) {
  const item = await tx.flowAutomation.findFirst({ where: { id, connectionId } });
  if (!item || item.updatedAt.toISOString() !== expected || Boolean(item.archivedAt) === archive) throw Error('stale');
  // A claim may already be inside the external HTTP request. Preserve its result
  // and let it settle before archiving instead of promising a cancelled send.
  if (archive && await tx.flowRun.count({ where: { automationId: id, status: 'PROCESSING' } })) throw Error('processing');
  if (!archive && await tx.flowAutomation.count({ where: { connectionId, archivedAt: null } }) >= 50) throw Error('limit');
  await tx.flowAutomation.update({ where: { id }, data: { archivedAt: archive ? new Date() : null, enabled: false } });
  await cancelPendingAutomationRuns(tx, id);
}
