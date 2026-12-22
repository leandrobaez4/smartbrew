import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const testUrl = process.env.INSTAGRAM_MVP_TEST_DATABASE_URL;
const mock = vi.hoisted(() => ({ enqueue: vi.fn(), send: vi.fn(), publicReply: vi.fn() }));

// Only run against an explicitly supplied, disposable local database. Every
// external send and queue publication is mocked even in the integration test.
vi.mock('./portal', async () => {
  const { PrismaClient } = await import('@prisma/client');
  return { portalDb: new PrismaClient({ datasourceUrl: process.env.INSTAGRAM_MVP_TEST_DATABASE_URL || 'postgresql://unused@127.0.0.1:1/unused_test' }) };
});
vi.mock('./queue/instagram-automation', async importOriginal => ({
  ...await importOriginal<typeof import('./queue/instagram-automation')>(), enqueueInstagramAutomationEvent: mock.enqueue,
}));
vi.mock('./instagram-messaging-api', async importOriginal => ({
  ...await importOriginal<typeof import('./instagram-messaging-api')>(), sendInstagramMessage: mock.send, sendInstagramCommentReply: mock.publicReply,
}));

import { portalDb } from './portal';
import { sealToken } from './portal-crypto';
import { ingestInstagramAutomationEvent, processInstagramAutomationEvent, sendManualInstagramReply } from './instagram-automation';
import { INSTAGRAM_AUTOMATION_SCOPES } from './instagram-login';

describe.skipIf(!testUrl)('Instagram multiclient automation with PostgreSQL', () => {
  const suffix = randomUUID();
  const memberIds = [`test-A-${suffix}`, `test-B-${suffix}`];
  const accounts = ['100000000001', '100000000002'];
  const text = 'Info por favor';

  beforeAll(() => {
    const url = new URL(testUrl!);
    if (!['127.0.0.1', 'localhost'].includes(url.hostname) || !url.pathname.endsWith('_test')) {
      throw new Error('Use a disposable localhost database whose name ends with _test');
    }
    vi.stubEnv('INSTAGRAM_TOKEN_ENCRYPTION_KEY', 'a'.repeat(64));
    vi.stubEnv('INSTAGRAM_OAUTH_CLIENT_ID', '12345');
    vi.stubEnv('INSTAGRAM_OAUTH_CLIENT_SECRET', 'test-only-secret');
  });
  beforeEach(() => {
    mock.enqueue.mockReset(); mock.send.mockReset(); mock.publicReply.mockReset();
    mock.send.mockResolvedValue({ messageId: 'meta-message-test' });
    mock.publicReply.mockResolvedValue('444');
  });
  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => {
    if (testUrl && ['127.0.0.1', 'localhost'].includes(new URL(testUrl).hostname) && new URL(testUrl).pathname.endsWith('_test')) {
      await portalDb.portalMember.deleteMany({ where: { id: { in: memberIds } } });
    }
    await portalDb.$disconnect();
    vi.unstubAllEnvs();
  });

  it('isolates concurrent claims, comments, manual replies and cascaded data removal', async () => {
    const authorizedAt = new Date(Date.now() - 60_000);
    const [a, b] = await Promise.all(memberIds.map((memberId, index) => portalDb.instagramConnection.create({
      data: {
        member: { create: { id: memberId, email: `${memberId}@example.invalid` } },
        instagramId: accounts[index], metaSubjectIdHash: `test-${suffix}-${index}`, username: `test_${index}`,
        encryptedToken: sealToken(`token-${index}`, memberId), expiresAt: new Date(Date.now() + 86400_000), authorizedAt,
        loginType: index === 1 ? 'UNIFIED' : 'INSTAGRAM', grantedScopes: index === 1 ? ['instagram_basic', 'instagram_manage_messages', 'instagram_manage_comments'] : [...INSTAGRAM_AUTOMATION_SCOPES], webhookSubscribed: true, automationEnabled: true,
        rules: { create: [{ kind: 'DM', keyword: 'info', responseText: `reply-${index}`, enabled: true }, { kind: 'COMMENT', keyword: 'info', responseText: `comment-reply-${index}`, publicReplyText: 'public-confirmation', enabled: true }] },
      },
    })));
    const dm = (accountId: string, externalId: string, message: string) => ({ accountId, kind: 'DM' as const, externalId, senderId: '999', mediaId: null, text: message, occurredAt: new Date(), deleted: false });
    await Promise.all([ingestInstagramAutomationEvent(dm(accounts[0], 'same-mid', text)), ingestInstagramAutomationEvent(dm(accounts[1], 'same-mid', text), 'UNIFIED'), ingestInstagramAutomationEvent(dm(accounts[0], 'same-mid', text))]);
    const rows = await portalDb.instagramAutomationEvent.findMany({ where: { connectionId: { in: [a.id, b.id] }, externalId: 'same-mid' } });
    expect(rows).toHaveLength(2);
    const crm = await portalDb.flowContact.findMany({ where: { connectionId: { in: [a.id, b.id] } }, include: { messages: true } });
    expect(crm).toHaveLength(2);
    expect(crm.every(contact => contact.instagramScopedId === '999' && contact.messages.length === 1)).toBe(true);
    const eventA = rows.find(row => row.connectionId === a.id)!;
    const eventB = rows.find(row => row.connectionId === b.id)!;
    await Promise.all([processInstagramAutomationEvent(eventA.id), processInstagramAutomationEvent(eventA.id), processInstagramAutomationEvent(eventB.id)]);
    expect(mock.send.mock.calls).toHaveLength(2);
    expect(mock.send).toHaveBeenCalledWith('token-0', accounts[0], { id: '999' }, 'Respuesta automática: reply-0', undefined, undefined, 'INSTAGRAM');
    expect(mock.send).toHaveBeenCalledWith('token-1', accounts[1], { id: '999' }, 'Respuesta automática: reply-1', undefined, undefined, 'UNIFIED');

    await ingestInstagramAutomationEvent(dm(accounts[0], 'manual-mid', 'human please'));
    const manual = await portalDb.instagramAutomationEvent.findUniqueOrThrow({ where: { connectionId_kind_externalId: { connectionId: a.id, kind: 'DM', externalId: 'manual-mid' } } });
    expect(await sendManualInstagramReply(memberIds[1], manual.id, 'wrong member')).toBe('UNAVAILABLE');
    expect(await sendManualInstagramReply(memberIds[0], manual.id, 'manual reply A')).toBe('SENT');
    const timeline = await portalDb.flowContact.findFirstOrThrow({ where: { connectionId: a.id, instagramScopedId: '999' }, include: { messages: true } });
    expect(timeline.automationPaused).toBe(true);
    expect(timeline.messages.map(message => message.text)).toEqual(expect.arrayContaining([text, 'Respuesta automática: reply-0', 'human please', 'manual reply A']));

    // Exact opt-out commands have precedence over even an explicitly configured rule.
    await portalDb.instagramAutomationRule.create({ data: { connectionId: a.id, kind: 'DM', keyword: 'stop', responseText: 'must not send' } });
    await portalDb.flowContact.update({ where: { id: timeline.id }, data: { automationPaused: false } });
    const queuedBeforeStop = dm(accounts[0], 'queued-before-stop', text);
    await ingestInstagramAutomationEvent(queuedBeforeStop);
    const beforeStop = await portalDb.instagramAutomationEvent.findUniqueOrThrow({ where: { connectionId_kind_externalId: { connectionId: a.id, kind: 'DM', externalId: 'queued-before-stop' } } });
    expect(beforeStop.status).toBe('QUEUED');
    const stop = { ...dm(accounts[0], 'stop-mid', ' STOP '), occurredAt: new Date(Date.now() - 1) };
    await ingestInstagramAutomationEvent(stop);
    expect((await portalDb.flowContact.findUniqueOrThrow({ where: { id: timeline.id } })).automationOptedOut).toBe(true);
    expect(await processInstagramAutomationEvent(beforeStop.id)).toBe('UNAVAILABLE');
    expect((await portalDb.instagramAutomationEvent.findUniqueOrThrow({ where: { id: beforeStop.id } })).status).toBe('RECEIVED');
    await ingestInstagramAutomationEvent(dm(accounts[0], 'blocked-mid', text));
    expect((await portalDb.instagramAutomationEvent.findFirstOrThrow({ where: { connectionId: a.id, externalId: 'blocked-mid' } })).status).toBe('RECEIVED');
    await portalDb.flowContact.update({ where: { id: timeline.id }, data: { automationPaused: true } });
    await ingestInstagramAutomationEvent(dm(accounts[0], 'start-mid', 'SUSCRIBIRSE'));
    await ingestInstagramAutomationEvent(stop);
    const optedIn = await portalDb.flowContact.findUniqueOrThrow({ where: { id: timeline.id } });
    expect(optedIn.automationOptedOut).toBe(false);
    expect(optedIn.automationPaused).toBe(true);
    expect((await portalDb.flowContact.findFirstOrThrow({ where: { connectionId: b.id } })).automationOptedOut).toBe(false);

    const occurredAt = new Date();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ id: '555', text, timestamp: occurredAt.toISOString(), media: { id: '666' }, from: { id: '999' } }))
      .mockResolvedValueOnce(Response.json({ id: '666', owner: { id: accounts[1] } }));
    vi.stubGlobal('fetch', fetchMock);
    await ingestInstagramAutomationEvent({ accountId: accounts[1], kind: 'COMMENT', externalId: '555', senderId: '999', mediaId: '666', text, occurredAt, deleted: false }, 'UNIFIED');
    const comment = await portalDb.instagramAutomationEvent.findUniqueOrThrow({ where: { connectionId_kind_externalId: { connectionId: b.id, kind: 'COMMENT', externalId: '555' } } });
    expect(await processInstagramAutomationEvent(comment.id)).toBe('SENT');
    expect(mock.send).toHaveBeenCalledWith('token-1', accounts[1], { comment_id: '555' }, 'Respuesta automática: comment-reply-1', undefined, undefined, 'UNIFIED');
    expect(mock.publicReply).toHaveBeenCalledExactlyOnceWith('token-1', '555', 'public-confirmation', 'UNIFIED');

    // Disconnection/authorization removal invalidates all tenant data and jobs,
    // while the other customer's independent rules and delivery records survive.
    await portalDb.instagramConnection.delete({ where: { id: a.id } });
    expect(await portalDb.instagramAutomationEvent.count({ where: { connectionId: a.id } })).toBe(0);
    expect(await portalDb.flowContact.count({ where: { connectionId: a.id } })).toBe(0);
    expect(await portalDb.flowInboxMessage.count({ where: { contactId: timeline.id } })).toBe(0);
    expect(await portalDb.instagramAutomationRule.count({ where: { connectionId: a.id } })).toBe(0);
    expect(await processInstagramAutomationEvent(eventA.id)).toBe('UNAVAILABLE');
    expect(await portalDb.instagramAutomationEvent.count({ where: { connectionId: b.id } })).toBe(2);
    expect(await portalDb.instagramAutomationRule.count({ where: { connectionId: b.id } })).toBe(2);
  });
});
