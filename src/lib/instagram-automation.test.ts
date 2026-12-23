import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  connection: new Map<string, any>(), event: new Map<string, any>(), rule: new Map<string, any>(),
  queue: vi.fn(), send: vi.fn(), publicReply: vi.fn(),
  tx: {
    portalMember: { updateMany: vi.fn() },
    instagramConnection: { findUnique: vi.fn() },
    instagramAutomationEvent: { findUnique: vi.fn(), upsert: vi.fn(), updateMany: vi.fn() },
    instagramAutomationRule: { findMany: vi.fn() },
    flowInboxMessage: { updateMany: vi.fn(), findFirst: vi.fn() },
    flowContact: { findUnique: vi.fn(), update: vi.fn() }, flowRun: { findFirst: vi.fn() },
  },
}));
vi.mock('./portal', () => ({ portalDb: { ...m.tx, $transaction: (operation: any) => operation(m.tx) } }));
vi.mock('./portal-crypto', () => ({ openToken: (value: string, owner: string) => `${value}:${owner}` }));
vi.mock('./instagram-login', async importOriginal => ({ ...await importOriginal<typeof import('./instagram-login')>(), instagramGraphRoot: (loginType?: string) => loginType === 'UNIFIED' ? 'https://graph.facebook.com/v27.0' : 'https://graph.instagram.com/v27.0' }));
vi.mock('./instagram-messaging-api', () => ({
  InstagramMessagingError: class extends Error { reason = 'uncertain_result'; uncertain = true; },
  sendInstagramMessage: m.send, sendInstagramCommentReply: m.publicReply,
}));
vi.mock('./queue/instagram-automation', () => ({ enqueueInstagramAutomationEvent: m.queue, validInstagramAutomationEventId: (id: unknown) => typeof id === 'string' }));
vi.mock('./flow-engine', () => ({ flowCandidate: vi.fn(async () => false), processFlowEvent: vi.fn(async () => null) }));
vi.mock('./flow-contacts', () => ({ contactAutomationPaused: vi.fn(async () => false), recordFlowInbound: vi.fn(), recordFlowOutgoing: vi.fn(), removeFlowEventMessages: vi.fn() }));
import { contactAutomationPaused, recordFlowInbound, removeFlowEventMessages } from './flow-contacts';
import { flowCandidate, processFlowEvent } from './flow-engine';
import { ingestInstagramAutomationEvent, processInstagramAutomationEvent, sendManualInstagramReply } from './instagram-automation';
import type { InstagramInboundEvent } from './instagram-automation-events';
import { instagramSubjectHash } from './instagram-signed-request';

const now = new Date('2026-11-13T10:00:00Z');
const authorizedAt = new Date(now.getTime() - 60_000);
function connection(id: string, instagramId: string, owner: string) {
  return { id, instagramId, memberId: owner, member: { disabled: false, reviewExpiresAt: null }, webhookSubscribed: true,
    automationEnabled: true, authorizedAt, expiresAt: new Date(now.getTime() + 86400_000), encryptedToken: `token-${owner}`, loginType: 'INSTAGRAM',
    grantedScopes: ['instagram_business_basic', 'instagram_business_manage_messages', 'instagram_business_manage_comments'] };
}
const eventFor = (accountId: string, overrides: Partial<InstagramInboundEvent> = {}): InstagramInboundEvent => ({
  accountId, kind: 'DM', externalId: 'same-message-id', senderId: '999', mediaId: null, text: ' INFO ', occurredAt: now, deleted: false, ...overrides,
});
const compound = (connectionId: string, kind: string, externalId: string) => `${connectionId}:${kind}:${externalId}`;
function setRule(connectionId: string, kind: string, responseText: string, publicReplyText: string | null = null, keyword = 'info', enabled = true) {
  m.rule.set(compound(connectionId, kind, keyword), { id: `rule-${connectionId}-${kind}-${keyword}`, connectionId, kind, keyword, enabled, responseText, publicReplyText });
}

beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(now); vi.resetAllMocks(); m.connection.clear(); m.event.clear(); m.rule.clear();
  m.connection.set('201', connection('connectionA', '201', 'memberA'));
  m.connection.set('202', connection('connectionB', '202', 'memberB'));
  setRule('connectionA', 'DM', 'oferta A'); setRule('connectionB', 'DM', 'oferta B');
  m.tx.portalMember.updateMany.mockResolvedValue({ count: 1 });
  vi.mocked(contactAutomationPaused).mockResolvedValue(false);
  m.tx.flowInboxMessage.updateMany.mockResolvedValue({ count: 1 });
  m.tx.flowInboxMessage.findFirst.mockResolvedValue(null);
  m.tx.flowContact.findUnique.mockResolvedValue(null);
  m.tx.flowRun.findFirst.mockResolvedValue(null);
  m.tx.instagramConnection.findUnique.mockImplementation(({ where }) => m.connection.get(where.instagramId) || null);
  m.tx.instagramAutomationRule.findMany.mockImplementation(({ where }) =>
    [...m.rule.values()].filter(rule => rule.connectionId === where.connectionId && rule.kind === where.kind && where.keyword.in.includes(rule.keyword)));
  m.tx.instagramAutomationEvent.upsert.mockImplementation(({ where, update, create }) => {
    const key = where.connectionId_kind_externalId;
    const id = compound(key.connectionId, key.kind, key.externalId);
    const row = m.event.get(id);
    const next = row ? { ...row, ...update } : { id, ...create };
    m.event.set(id, next);
    return next;
  });
  m.tx.instagramAutomationEvent.findUnique.mockImplementation(({ where }) => {
    const key = where.connectionId_kind_externalId;
    const row = m.event.get(key ? compound(key.connectionId, key.kind, key.externalId) : where.id);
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
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it.each(['Info por favor', 'infoooooo', 'inf', 'infs', 'ifno', 'me pasas inf porfa'])('isolates %s and the same event ID across two clients and deduplicates worker retries', async text => {
  await ingestInstagramAutomationEvent(eventFor('201', { text }));
  await ingestInstagramAutomationEvent(eventFor('202', { text }));
  await ingestInstagramAutomationEvent(eventFor('201', { text }));
  const idA = compound('connectionA', 'DM', 'same-message-id');
  const idB = compound('connectionB', 'DM', 'same-message-id');
  expect(m.queue.mock.calls).toEqual([[idA], [idB], [idA]]);
  expect(await processInstagramAutomationEvent(idA)).toBe('SENT');
  expect(await processInstagramAutomationEvent(idA)).toBe('UNAVAILABLE');
  expect(await processInstagramAutomationEvent(idB)).toBe('SENT');
  expect(m.send.mock.calls).toEqual([
    ['token-memberA:memberA', '201', { id: '999' }, 'Respuesta automática: oferta A', undefined, undefined, 'INSTAGRAM'],
    ['token-memberB:memberB', '202', { id: '999' }, 'Respuesta automática: oferta B', undefined, undefined, 'INSTAGRAM'],
  ]);
});

it.each(['info por favor', 'infoooooo', 'inf', 'infs', 'ifno'])('prioritizes exact rule %s and respects it when disabled', async text => {
  setRule('connectionA', 'DM', 'oferta exacta A', null, text);
  setRule('connectionB', 'DM', 'oferta exacta B', null, text, false);
  await ingestInstagramAutomationEvent(eventFor('201', { text }));
  await ingestInstagramAutomationEvent(eventFor('202', { text }));
  const idA = compound('connectionA', 'DM', 'same-message-id');
  const idB = compound('connectionB', 'DM', 'same-message-id');
  expect(m.event.get(idA).status).toBe('QUEUED');
  expect(m.event.get(idB).status).toBe('RECEIVED');
  expect(await processInstagramAutomationEvent(idA)).toBe('SENT');
  expect(await processInstagramAutomationEvent(idB)).toBe('UNAVAILABLE');
  expect(m.send.mock.calls).toEqual([['token-memberA:memberA', '201', { id: '999' }, 'Respuesta automática: oferta exacta A', undefined, undefined, 'INSTAGRAM']]);
});

it.each(['No quiero info por favor', 'La info es falsa', 'no quiero infs', 'gracias por la inf', 'fin', 'influencer'])('does not automate a negative or incidental request: %s', async text => {
  await ingestInstagramAutomationEvent(eventFor('201', { text }));
  expect(m.event.get(compound('connectionA', 'DM', 'same-message-id')).status).toBe('RECEIVED');
  expect(m.queue).not.toHaveBeenCalled();
  expect(m.send).not.toHaveBeenCalled();
});

it('does not let another member reply manually and allows the owner of a paused automation to respond to an inbound DM', async () => {
  m.connection.get('201').automationEnabled = false;
  await ingestInstagramAutomationEvent(eventFor('201'));
  const id = compound('connectionA', 'DM', 'same-message-id');
  expect(m.event.get(id).status).toBe('RECEIVED');
  expect(await sendManualInstagramReply('memberB', id, 'hola B')).toBe('UNAVAILABLE');
  expect(await sendManualInstagramReply('memberA', id, 'hola A')).toBe('SENT');
  expect(await sendManualInstagramReply('memberA', id, 'otra vez')).toBe('UNAVAILABLE');
  expect(m.send.mock.calls).toEqual([['token-memberA:memberA', '201', { id: '999' }, 'hola A', undefined, undefined, 'INSTAGRAM']]);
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

it.each(['Info por favor', 'inf', 'infs', 'inof'])('validates comment %s age and media ownership and records a public reply only after private send', async text => {
  setRule('connectionA', 'COMMENT', 'link A', 'Te enviamos el link');
  await ingestInstagramAutomationEvent(eventFor('201', { kind: 'COMMENT', externalId: '301', mediaId: '401', text }));
  const id = compound('connectionA', 'COMMENT', '301');
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({ id: '301', text, timestamp: now.toISOString(), media: { id: '401' }, from: { id: '999' } }))
    .mockResolvedValueOnce(Response.json({ id: '401', owner: { id: '201' } }));
  vi.stubGlobal('fetch', fetchMock);
  expect(await processInstagramAutomationEvent(id)).toBe('SENT');
  expect(m.send).toHaveBeenCalledWith('token-memberA:memberA', '201', { comment_id: '301' }, 'Respuesta automática: link A', undefined, undefined, 'INSTAGRAM');
  expect(m.publicReply).toHaveBeenCalledWith('token-memberA:memberA', '301', 'Te enviamos el link', 'INSTAGRAM');
  expect(m.event.get(id)).toMatchObject({ status: 'SENT', publicReplyStatus: 'SENT' });
});

it('accepts Instagram Login comments from another app user and verifies numeric and app-scoped media owner IDs', async () => {
  vi.stubEnv('INSTAGRAM_TOKEN_ENCRYPTION_KEY', 'b'.repeat(64));
  m.connection.get('201').metaSubjectIdHash = instagramSubjectHash('17841401234567891');
  setRule('connectionA', 'COMMENT', 'link A', 'Te enviamos el link');
  await ingestInstagramAutomationEvent(eventFor('201', { kind: 'COMMENT', externalId: '301', mediaId: '401' }));
  const id = compound('connectionA', 'COMMENT', '301');
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(Response.json({ id: '301', text: 'INFO', timestamp: now.toISOString(), media: { id: '401' }, from: { id: '999' }, user: { id: '888' } }))
    .mockResolvedValueOnce(new Response('{"id":"401","owner":{"id":17841401234567891}}')));
  expect(await processInstagramAutomationEvent(id)).toBe('SENT');
  expect(m.send).toHaveBeenCalledExactlyOnceWith('token-memberA:memberA', '201', { comment_id: '301' }, 'Respuesta automática: link A', undefined, undefined, 'INSTAGRAM');
  expect(m.publicReply).toHaveBeenCalledExactlyOnceWith('token-memberA:memberA', '301', 'Te enviamos el link', 'INSTAGRAM');
});

it('retries comment validation without the optional from field if Instagram denies that field', async () => {
  setRule('connectionA', 'COMMENT', 'link A');
  await ingestInstagramAutomationEvent(eventFor('201', { kind: 'COMMENT', externalId: '301', mediaId: '401' }));
  const mock = vi.fn()
    .mockResolvedValueOnce(Response.json({ error: { code: 200, message: 'Permissions error' } }, { status: 400 }))
    .mockResolvedValueOnce(Response.json({ id: '301', text: 'INFO', timestamp: now.toISOString(), media: { id: '401' }, hidden: false }))
    .mockResolvedValueOnce(Response.json({ id: '401', owner: '201' }));
  vi.stubGlobal('fetch', mock);
  expect(await processInstagramAutomationEvent(compound('connectionA', 'COMMENT', '301'))).toBe('SENT');
  expect(new URL(mock.mock.calls[1][0]).searchParams.get('fields')).toBe('id,text,timestamp,media,hidden,user');
  expect(m.send).toHaveBeenCalledExactlyOnceWith('token-memberA:memberA', '201', { comment_id: '301' }, 'Respuesta automática: link A', undefined, undefined, 'INSTAGRAM');
});

it.each([
  { from: { id: '998' } },
  { user: { id: '888' } },
  { hidden: true },
  { from: null },
  { text: 'edited' },
  { media: { id: '402' } },
])('declines an ineligible comment despite a valid webhook: %j', async overrides => {
  vi.stubEnv('INSTAGRAM_TOKEN_ENCRYPTION_KEY', 'b'.repeat(64));
  m.connection.get('201').metaSubjectIdHash = instagramSubjectHash('888');
  setRule('connectionA', 'COMMENT', 'link A');
  await ingestInstagramAutomationEvent(eventFor('201', { kind: 'COMMENT', externalId: '301', mediaId: '401' }));
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({
    id: '301', text: 'INFO', timestamp: now.toISOString(), media: { id: '401' }, from: { id: '999' }, ...overrides,
  })));
  expect(await processInstagramAutomationEvent(compound('connectionA', 'COMMENT', '301'))).toBe('UNAVAILABLE');
  expect(m.send).not.toHaveBeenCalled();
  expect(m.publicReply).not.toHaveBeenCalled();
});

it('does not send a claimed generic comment response if a higher priority exact rule is configured before sending', async () => {
  setRule('connectionA', 'COMMENT', 'link A');
  const text = 'Info por favor';
  await ingestInstagramAutomationEvent(eventFor('201', { kind: 'COMMENT', externalId: '301', mediaId: '401', text }));
  const id = compound('connectionA', 'COMMENT', '301');
  const fetchMock = vi.fn().mockImplementationOnce(async () => {
    setRule('connectionA', 'COMMENT', 'link exacto A', null, 'info por favor');
    return Response.json({ id: '301', text, timestamp: now.toISOString(), media: { id: '401' }, from: { id: '999' } });
  }).mockResolvedValueOnce(Response.json({ id: '401', owner: { id: '201' } }));
  vi.stubGlobal('fetch', fetchMock);
  expect(await processInstagramAutomationEvent(id)).toBe('UNAVAILABLE');
  expect(m.event.get(id)).toMatchObject({ status: 'SKIPPED', errorCode: 'authorization_or_rule_changed' });
  expect(m.send).not.toHaveBeenCalled();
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

it('only queues live events for published flow candidates and never falls through to a legacy rule', async () => {
  setRule('connectionA', 'COMMENT', 'ordinary comment', 'public reply');
  setRule('connectionA', 'LIVE_COMMENT', 'unsupported legacy live', 'public reply');
  const live = { kind: 'LIVE_COMMENT', externalId: 'live-event', mediaId: '401' } as const;
  await ingestInstagramAutomationEvent(eventFor('201', live));
  expect(m.event.get(compound('connectionA', 'LIVE_COMMENT', 'live-event'))).toMatchObject({ status: 'SKIPPED', text: null, senderId: null });
  expect(m.queue).not.toHaveBeenCalled();
  expect(m.tx.instagramAutomationRule.findMany).not.toHaveBeenCalled();

  vi.mocked(flowCandidate).mockResolvedValueOnce(true);
  await ingestInstagramAutomationEvent(eventFor('201', { ...live, externalId: 'live-flow' }));
  const id = compound('connectionA', 'LIVE_COMMENT', 'live-flow');
  expect(m.queue).toHaveBeenCalledExactlyOnceWith(id);
  expect(recordFlowInbound).not.toHaveBeenCalled();
  vi.mocked(processFlowEvent).mockResolvedValueOnce(null);
  expect(await processInstagramAutomationEvent(id)).toBe('UNAVAILABLE');
  expect(m.event.get(id)).toMatchObject({ status: 'SKIPPED', errorCode: 'no_live_flow', text: null, senderId: null });
  expect(m.tx.instagramAutomationRule.findMany).not.toHaveBeenCalled();
  expect(m.send).not.toHaveBeenCalled();
  expect(m.publicReply).not.toHaveBeenCalled();
});


it('records DM identities only, and pauses queued automation before sending', async () => {
  await ingestInstagramAutomationEvent(eventFor('201'));
  expect(recordFlowInbound).toHaveBeenCalledExactlyOnceWith(m.tx, expect.objectContaining({ connectionId: 'connectionA', senderId: '999' }));
  vi.mocked(contactAutomationPaused).mockResolvedValue(true);
  const id = compound('connectionA', 'DM', 'same-message-id');
  expect(await processInstagramAutomationEvent(id)).toBe('UNAVAILABLE');
  expect(m.send).not.toHaveBeenCalled();
  await ingestInstagramAutomationEvent(eventFor('201', { kind: 'COMMENT', externalId: '301', mediaId: '401' }));
  expect(recordFlowInbound).toHaveBeenCalledTimes(1);
  await ingestInstagramAutomationEvent(eventFor('201', { deleted: true, text: null }));
  expect(removeFlowEventMessages).toHaveBeenCalledWith(m.tx, id);
});

it('ignores another provider’s webhook before storing data or recording deletion', async () => {
  const account = m.connection.get('201');
  account.loginType = 'UNIFIED';
  account.grantedScopes = ['instagram_basic', 'instagram_manage_messages', 'instagram_manage_comments'];
  expect(await ingestInstagramAutomationEvent(eventFor('201'))).toBe('ignored');
  expect(await ingestInstagramAutomationEvent(eventFor('202'), 'UNIFIED')).toBe('ignored');
  expect(m.event.size).toBe(0);
  expect(await ingestInstagramAutomationEvent(eventFor('201'), 'UNIFIED')).toBe('queued');
  await ingestInstagramAutomationEvent(eventFor('201', { deleted: true, text: null }), 'INSTAGRAM');
  const id = compound('connectionA', 'DM', 'same-message-id');
  expect(m.event.get(id).status).toBe('QUEUED');
  expect(await processInstagramAutomationEvent(id)).toBe('SENT');
  expect(m.send).toHaveBeenCalledExactlyOnceWith('token-memberA:memberA', '201', { id: '999' }, 'Respuesta automática: oferta A', undefined, undefined, 'UNIFIED');
});
