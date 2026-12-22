import { expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ events: vi.fn(), contacts: vi.fn(), inbox: vi.fn(), runs: vi.fn(), automations: vi.fn(), leadCounts: vi.fn(), links: vi.fn() }));
vi.mock('./portal', () => ({ portalDb: {
  instagramAutomationEvent: { groupBy: mock.events }, flowContact: { groupBy: mock.contacts }, flowInboxMessage: { groupBy: mock.inbox }, flowRun: { groupBy: mock.runs }, flowAutomation: { findMany: mock.automations }, $queryRaw: mock.leadCounts, flowTrackedLink: { findMany: mock.links },
} }));
import { flowAnalyticsPeriod, readFlowAnalytics } from './flow-analytics';
it('allows only supported periods and scopes both window counts and contact snapshot', async () => {
  expect(['7', '14', '30', '100', null].map(flowAnalyticsPeriod)).toEqual([7,14,30,30,30]);
  const now = new Date('2026-12-20T00:00:00Z');
  const authorizedAt = new Date('2026-11-01T00:00:00Z');
  const row = (count: number) => ({ _count: { _all: count } });
  mock.events.mockResolvedValueOnce([{ status: 'FAILED', ...row(2) }, { status: 'SENT', ...row(3) }, { status: 'DELETED', ...row(1) }]).mockResolvedValueOnce([]);
  mock.contacts.mockResolvedValue([{ status: 'OPEN', automationPaused: true, ...row(4) }]);
  mock.inbox.mockResolvedValue([{ direction: 'IN', status: 'RECEIVED', ...row(8) }, { direction: 'OUT', origin: 'HUMAN', status: 'SENT', ...row(3) }]);
  mock.runs.mockResolvedValue([{ status: 'COMPLETED', ...row(2) }]);
  mock.automations.mockResolvedValue([]);
  mock.leadCounts.mockResolvedValue([{ emails: 2, phones: 1 }]);
  mock.links.mockResolvedValue([{ id: 'link', automationId: 'flow', destination: 'https://shop.example.test/path?key=secret', clicks: [{ count: 3 }, { count: 2 }] }]);
  const result = await readFlowAnalytics('account-A', authorizedAt, 7, now);
  expect(result.links[0]?.destination).toBe('shop.example.test');
  expect(result.metrics).toMatchObject({ events: 5, accepted: 3, failed: 2, runs: 2, contacts: 4, paused: 4, open: 4, inbound: 8, outbound: 3, human: 3, emails: 2, phones: 1, clicks: 5 });
  expect(mock.events).toHaveBeenCalledWith(expect.objectContaining({ where: { connectionId: 'account-A', createdAt: { gte: new Date('2026-12-13T00:00:00Z'), lte: now } } }));
  expect(mock.contacts).toHaveBeenCalledWith(expect.objectContaining({ where: { connectionId: 'account-A', authorizationAt: authorizedAt } }));
  expect(mock.inbox).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ contact: { connectionId: 'account-A', authorizationAt: authorizedAt } }) }));
  expect(mock.links).toHaveBeenCalledWith(expect.objectContaining({ where: { authorizationAt: authorizedAt, automation: { connectionId: 'account-A' } } }));
  expect(mock.leadCounts.mock.calls[0].slice(1)).toEqual(['account-A', authorizedAt]);
  expect(mock.leadCounts.mock.calls[0][0].join('$')).toContain("::timestamptz AT TIME ZONE 'UTC'");
});
