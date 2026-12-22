import { expect, it, vi } from 'vitest';
import type { Prisma } from '@prisma/client';
import { comparePeriods, readFlowInsights } from './flow-insights';

it('computes comparable windows, counts accepted step messages and ranks known posts', async () => {
  const runCount = vi.fn().mockResolvedValue(5);
  const groupBy = vi.fn().mockResolvedValue([{ _count: { _all: 6 } }, { _count: { _all: 4 } }]);
  const stepCount = vi.fn().mockResolvedValueOnce(12).mockResolvedValueOnce(8);
  const contactCount = vi.fn().mockResolvedValueOnce(4).mockResolvedValueOnce(0);
  const query = vi.fn().mockResolvedValue([{ responding: 3, seconds: 40 }]);
  const posts = vi.fn().mockResolvedValue([{ mediaId: '123', status: 'SENT', _count: { _all: 4 } }, { mediaId: '123', status: 'FAILED', _count: { _all: 2 } }]);
  const db = { flowAutomation: { count: vi.fn().mockResolvedValue(2) }, flowRun: { count: runCount, groupBy }, flowStepRun: { count: stepCount }, flowContact: { count: contactCount }, instagramAutomationEvent: { groupBy: posts }, $queryRaw: query } as unknown as Prisma.TransactionClient;
  const now = new Date('2026-12-22T15:00:00Z');
  const authorizedAt = new Date('2026-11-01T15:00:00Z');
  const result = await readFlowInsights('tenant', authorizedAt, 7, now, db);
  expect(result).toMatchObject({ activeFlows: 2, executingFlows: 2, runs: 10, messages: 12, newContacts: 4, previousAvailable: true, previousRuns: 5, previousMessages: 8, previousContacts: 0, posts: [{ id: '123', comments: 6, accepted: 4 }] });
  expect(stepCount).toHaveBeenCalledWith({ where: { run: { connectionId: 'tenant', authorizationAt: authorizedAt }, status: 'SENT', createdAt: { gte: new Date('2026-12-15T15:00:00Z'), lt: now } } });
  expect(comparePeriods(10, 5)).toBe(100);
  expect(comparePeriods(1, 0)).toBeNull();
  await readFlowInsights('tenant', authorizedAt, 30, now, db);
  expect(runCount).toHaveBeenCalledTimes(1);
});
