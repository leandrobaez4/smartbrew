import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  connection: new Map<string, any>(), event: new Map<string, any>(), rule: new Map<string, any>(),
  queue: vi.fn(), send: vi.fn(), publicReply: vi.fn(),
  tx: {
    portalMember: { updateMany: vi.fn() },
    instagramConnection: { findUnique: vi.fn() },
    instagramAutomationEvent: { findUnique: vi.fn(), upsert: vi.fn(), updateMany: vi.fn() },
    instagramAutomationRule: { findUnique: vi.fn(), findFirst: vi.fn() },
  },
}));
vi.mock('./portal', () => ({ portalDb: { ...m.tx, $transaction: (operation: any) => operation(m.tx) } }));
vi.mock('./portal-crypto', () => ({ openToken: (value: string, owner: string) => `${value}:${owner}` }));
vi.mock('./instagram-login', () => ({ instagramLoginConfig: () => ({ version: 'v27.0' }) }));
vi.mock('./instagram-messaging-api', () => ({
  InstagramMessagingError: class extends Error { reason = 'uncertain_result'; uncertain = true; },
  sendInstagramMessage: m.send, sendInstagramCommentReply: m.publicReply,
}));
vi.mock('./queue/instagram-automation', () => ({ enqueueInstagramAutomationEvent: m.queue, validInstagramAutomationEventId: (id: unknown) => typeof id === 'string' }));
import { ingestInstagramAutomationEvent, processInstagramAutomationEvent, sendManualInstagramReply } from './instagram-automation';
import type { InstagramInboundEvent } from './instagram-automation-events';

const now = new Date('2026-11-13T10:00:00Z');
const authorizedAt = new Date(now.getTime() - 60_000);
function connection(id: string, instagramId: string, owner: string) {
  return { id, instagramId, memberId: owner, member: { disabled: false, reviewExpiresAt: null }, webhookSubscribed: true,
    automationEnabled: true, authorizedAt, expiresAt: new Date(now.getTime() + 86400_000), encryptedToken: `token-${owner}`,
    grantedScopes: ['instagram_business_basic', 'instagram_business_manage_messages', 'instagram_business_manage_comments'] };
}
const eventFor = (accountId: string, overrides: Partial<InstagramInboundEvent> = {}): InstagramInboundEvent => ({
  accountId, kind: 'DM', externalId: 'same-message-id', senderId: '999', mediaId: null, text: ' INFO ', occurredAt: now, deleted: false, ...overrides,
});
const compound = (connectionId: string, kind: string, externalId: string) => `${connectionId}:${kind}:${externalId}`;
function setRule(connectionId: string, kind: string, responseText: string, publicReplyText: string | null = null) {
  m.rule.set(compound(connectionId, kind, 'info'), { id: `rule-${connectionId}-${kind}`, connectionId, kind, keyword: 'info', enabled: true, responseText, publicReplyText });
}

beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(now); vi.resetAllMocks(); m.connection.clear(); m.event.clear(); m.rule.clear();
  m.connection.set('201', connection('connectionA', '201', 'memberA'));
  m.connection.set('202', connection('connectionB', '202', 'memberB'));
  setRule('connectionA', 'DM', 'oferta A'); setRule('connectionB', 'DM', 'oferta B');
  m.tx.portalMember.updateMany.mockResolvedValue({ count: 1 });
  m.tx.instagramConnection.findUnique.mockImplementation(({ where }) => m.connection.get(where.instagramId) || null);
  m.tx.instagramAutomationRule.findUnique.mockImplementation(({ where }) => {
    const key = where.connectionId_kind_keyword;
    return m.rule.get(compound(key.connectionId, key.kind, key.keyword)) || null;
  });
  m.tx.instagramAutomationRule.findFirst.mockImplementation(({ where }) => [...m.rule.values()].find(rule => rule.id === where.id && rule.connectionId === where.connectionId) || null);
  m.tx.instagramAutomationEvent.upsert.mockImplementation(({ where, update, create }) => {
    const key = where.connectionId_kind_externalId;
    const id = compound(key.connectionId, key.kind, key.externalId);
    const row = m.event.get(id);
    const next = row ? { ...row, ...update } : { id, ...create };
    m.event.set(id, next);
    return next;
  });
  m.tx.instagramAutomationEvent.findUnique.mockImplementation(({ where }) => {
    const row = m.event.get(where.id);
    const connection = [...m.connection.values()].find(value => value.id === row?.connectionId);
    return row && connection ? { ...row, connection: { ...connection } } : null;
  });
  m.tx.instagramAutomationEvent.updateMany.mockImplementation(({ where, data }) => {
    const row = m.event.get(where.id);
    if (!row || row.status !== where.status || (where.publicReplyStatus && row.publicReplyStatus !== where.publicReplyStatus)) return { count: 0 };
    m.event.set(where.id, { ...row, ...data });
    return { count: 1 };
  });
  m.send.mockResolvedValue({ messageId: 'meta-message-id' });
  m.publicReply.mockResolvedValue('555');
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('isolates the same keyword and event ID across two clients and deduplicates worker retries', async () => {
  await ingestInstagramAutomationEvent(eventFor('201'));
  await ingestInstagramAutomationEvent(eventFor('202'));
  await ingestInstagramAutomationEvent(eventFor('201'));
  const idA = compound('connectionA', 'DM', 'same-message-id');
  const idB = compound('connectionB', 'DM', 'same-message-id');
  expect(m.queue.mock.calls).toEqual([[idA], [idB], [idA]]);
  expect(await processInstagramAutomationEvent(idA)).toBe('SENT');
  expect(await processInstagramAutomationEvent(idA)).toBe('UNAVAILABLE');
  expect(await processInstagramAutomationEvent(idB)).toBe('SENT');
  expect(m.send.mock.calls).toEqual([
    ['token-memberA:memberA', '201', { id: '999' }, 'Respuesta automática: oferta A'],
    ['token-memberB:memberB', '202', { id: '999' }, 'Respuesta automática: oferta B'],
  ]);
});

it('does not let another member reply manually and allows the owner of a paused automation to respond to an inbound DM', async () => {
  m.connection.get('201').automationEnabled = false;
  await ingestInstagramAutomationEvent(eventFor('201'));
  const id = compound('connectionA', 'DM', 'same-message-id');
  expect(m.event.get(id).status).toBe('RECEIVED');
  expect(await sendManualInstagramReply('memberB', id, 'hola B')).toBe('UNAVAILABLE');
  expect(await sendManualInstagramReply('memberA', id, 'hola A')).toBe('SENT');
  expect(await sendManualInstagramReply('memberA', id, 'otra vez')).toBe('UNAVAILABLE');
  expect(m.send.mock.calls).toEqual([['token-memberA:memberA', '201', { id: '999' }, 'hola A']]);
});

it('cancels a deleted message, prevents replay and skips stale authorization or expired processing', async () => {
  await ingestInstagramAutomationEvent(eventFor('201'));
  await ingestInstagramAutomationEvent(eventFor('201', { deleted: true, text: null }));
  await ingestInstagramAutomationEvent(eventFor('201'));
  const id = compound('connectionA', 'DM', 'same-message-id');
  expect(m.event.get(id)).toMatchObject({ status: 'DELETED', text: null, senderId: null });
  expect(await processInstagramAutomationEvent(id)).toBe('UNAVAILABLE');
  await ingestInstagramAutomationEvent(eventFor('202'));
  m.connection.get('202').authorizedAt = now;
  expect(await processInstagramAutomationEvent(compound('connectionB', 'DM', 'same-message-id'))).toBe('UNAVAILABLE');
  expect(m.send).not.toHaveBeenCalled();
});

it('retains an uncertain send and never retries it automatically', async () => {
  await ingestInstagramAutomationEvent(eventFor('201'));
  const id = compound('connectionA', 'DM', 'same-message-id');
  m.send.mockRejectedValueOnce(new Error('sensitive provider error'));
  expect(await processInstagramAutomationEvent(id)).toBe('UNCERTAIN');
  expect(m.event.get(id)).toMatchObject({ status: 'UNCERTAIN', errorCode: 'uncertain_result' });
  expect(await processInstagramAutomationEvent(id)).toBe('UNAVAILABLE');
  expect(m.send).toHaveBeenCalledTimes(1);
});

it('validates comment age and media ownership and records a public reply only after private send', async () => {
  setRule('connectionA', 'COMMENT', 'link A', 'Te enviamos el link');
  await ingestInstagramAutomationEvent(eventFor('201', { kind: 'COMMENT', externalId: '301', mediaId: '401' }));
  const id = compound('connectionA', 'COMMENT', '301');
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({ id: '301', text: 'INFO', timestamp: now.toISOString(), media: { id: '401' }, from: { id: '999' } }))
    .mockResolvedValueOnce(Response.json({ id: '401', owner: { id: '201' } }));
  vi.stubGlobal('fetch', fetchMock);
  expect(await processInstagramAutomationEvent(id)).toBe('SENT');
  expect(m.send).toHaveBeenCalledWith('token-memberA:memberA', '201', { comment_id: '301' }, 'Respuesta automática: link A');
  expect(m.publicReply).toHaveBeenCalledWith('token-memberA:memberA', '301', 'Te enviamos el link');
  expect(m.event.get(id)).toMatchObject({ status: 'SENT', publicReplyStatus: 'SENT' });
});

it('ignores a mention on someone else’s post or an old comment resent as a fresh webhook', async () => {
  setRule('connectionA', 'COMMENT', 'link A');
  const sample = { id: '301', text: 'INFO', timestamp: now.toISOString(), media: { id: '401' }, from: { id: '999' } };
  const mock = vi.fn().mockResolvedValueOnce(Response.json(sample)).mockResolvedValueOnce(Response.json({ id: '401', owner: { id: '202' } }))
    .mockResolvedValueOnce(Response.json({ ...sample, id: '302', timestamp: new Date(now.getTime() - 8 * 86400_000).toISOString() }));
  vi.stubGlobal('fetch', mock);
  await ingestInstagramAutomationEvent(eventFor('201', { kind: 'COMMENT', externalId: '301', mediaId: '401' }));
  await ingestInstagramAutomationEvent(eventFor('201', { kind: 'COMMENT', externalId: '302', mediaId: '401' }));
  expect(await processInstagramAutomationEvent(compound('connectionA', 'COMMENT', '301'))).toBe('UNAVAILABLE');
  expect(await processInstagramAutomationEvent(compound('connectionA', 'COMMENT', '302'))).toBe('UNAVAILABLE');
  expect(m.send).not.toHaveBeenCalled();
});
