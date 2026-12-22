import { expect, it, beforeEach, vi } from 'vitest';
const m = vi.hoisted(() => ({ automation: vi.fn(), upsert: vi.fn(), find: vi.fn(), click: vi.fn() }));
vi.mock('./portal', () => ({ portalDb: { flowAutomation: { findFirst: m.automation }, flowTrackedLink: { upsert: m.upsert, findUnique: m.find }, flowLinkClickDay: { upsert: m.click } } }));
vi.mock('./instagram-portal-origin', () => ({ instagramClientPortalOrigin: () => 'https://flow.smartbrew.tech' }));
import { clickDay, resolveTrackedLink, trackFlowButtons, validTrackedDestination } from './flow-link-tracking';
const id = 'a'.repeat(48);
const authorizedAt = new Date('2026-11-13T00:00:00Z');
const now = new Date('2026-11-15T02:03:04Z');
const url = 'https://shop.example.test/p?a=1';
const connection = { authorizedAt, member: { disabled: false, reviewExpiresAt: null, reviewTokenHash: null } };
const link = { destination: url, authorizationAt: authorizedAt, automation: { connection } };

beforeEach(() => { vi.resetAllMocks(); m.automation.mockResolvedValue({ id: 'flow' }); m.upsert.mockResolvedValue({ id, destination: url }); m.find.mockResolvedValue(link); });
it('tracks only opted-in buttons linked to the current authorized account', async () => {
  expect(await trackFlowButtons('account', 'flow', authorizedAt, [{ title: 'Compra', url }])).toEqual([{ title: 'Compra', url }]);
  expect(m.automation).not.toHaveBeenCalled();
  expect(await trackFlowButtons('account', 'flow', authorizedAt, [{ title: 'Compra', url, trackClicks: true }])).toEqual([{ title: 'Compra', url: `https://flow.smartbrew.tech/r/${id}` }]);
  expect(m.automation).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'flow', connectionId: 'account', connection: { authorizedAt, member: { disabled: false } } } }));
  expect(m.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ id: expect.stringMatching(/^[a-f0-9]{48}$/), destination: url, automationId: 'flow', authorizationAt: authorizedAt }) }));
  m.upsert.mockRejectedValue(new Error('database down'));
  expect(await trackFlowButtons('account', 'flow', authorizedAt, [{ title: 'Compra', url, trackClicks: true }])).toEqual([{ title: 'Compra', url }]);
});
it('rejects unsafe destinations and recursion', () => {
  for (const bad of ['javascript:alert(1)', 'http://example.test/', 'https://username:password@example.test/', 'https://flow.smartbrew.tech/r/123', 'https://127.0.0.1/', 'https://localhost/', 'https://127.1/', 'https://example.test\\evil']) expect(validTrackedDestination(bad), bad).toBe(false);
  expect(validTrackedDestination(url)).toBe(true);
});
it('only returns stored valid current links and aggregates by UTC day', async () => {
  expect(await resolveTrackedLink('../evil', now)).toBeNull();
  expect(m.find).not.toHaveBeenCalled();
  expect(await resolveTrackedLink(id, now)).toBe(url);
  expect(m.click).toHaveBeenCalledWith({ where: { linkId_day: { linkId: id, day: clickDay(now) } }, update: { count: { increment: 1 } }, create: { linkId: id, day: new Date('2026-11-15T00:00:00Z'), count: 1 } });
  m.find.mockResolvedValueOnce({ ...link, authorizationAt: new Date('2026-11-12T00:00:00Z') });
  expect(await resolveTrackedLink(id, now)).toBeNull();
  m.find.mockResolvedValueOnce({ ...link, destination: 'https://flow.smartbrew.tech/r/other' });
  expect(await resolveTrackedLink(id, now)).toBeNull();
  expect(m.click).toHaveBeenCalledTimes(1);
});
