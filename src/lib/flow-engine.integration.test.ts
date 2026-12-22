import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Prisma } from '@prisma/client';
const testUrl = process.env.INSTAGRAM_MVP_TEST_DATABASE_URL;
const mock = vi.hoisted(() => ({ enqueue: vi.fn(), queueRun: vi.fn(), send: vi.fn(), publicReply: vi.fn(), nextPost: vi.fn(), validateComment: vi.fn() }));
vi.mock('./portal', async () => {
  const { PrismaClient } = await import('@prisma/client');
  return { portalDb: new PrismaClient({ datasourceUrl: process.env.INSTAGRAM_MVP_TEST_DATABASE_URL || 'postgresql://unused@127.0.0.1:1/unused_test' }) };
});
vi.mock('./queue/instagram-automation', async importOriginal => ({ ...await importOriginal<typeof import('./queue/instagram-automation')>(), enqueueInstagramAutomationEvent: mock.enqueue }));
vi.mock('./flow-engine-queue', () => ({ queueFlowRun: mock.queueRun }));
vi.mock('./instagram-messaging-api', async importOriginal => ({ ...await importOriginal<typeof import('./instagram-messaging-api')>(), sendInstagramMessage: mock.send, sendInstagramCommentReply: mock.publicReply }));
vi.mock('./flow-ai', () => ({ resolveFlowIntent: vi.fn(async () => null), resolveFlowAnswer: vi.fn(async () => null), resolveFlowProduct: vi.fn(async () => null) }));
vi.mock('./flow-next-post', () => ({ findNextFlowPost: mock.nextPost }));
vi.mock('./instagram-comment-validation', () => ({ validateInstagramComment: mock.validateComment }));

import { portalDb } from './portal';
import { sealToken } from './portal-crypto';
import { flowTemplates, newFlowGraph } from './flow-engine-graph';
import { executeFlowRun, maintainFlowRuns } from './flow-engine';
import { hasPendingNextPost, setAutomationArchived } from './flow-organization';
import { ingestInstagramAutomationEvent, processInstagramAutomationEvent } from './instagram-automation';
import { INSTAGRAM_AUTOMATION_SCOPES } from './instagram-login';
import { INSTAGRAM_LIVE_COMMENT_WINDOW_MS } from './instagram-automation-events';

describe.skipIf(!testUrl)('Flow graph execution on disposable PostgreSQL', () => {
  const suffix = randomUUID();
  const memberId = `flow-engine-${suffix}`;
  const accountId = '100000005501';
  const safeDb = () => testUrl && ['127.0.0.1', 'localhost'].includes(new URL(testUrl).hostname) && new URL(testUrl).pathname.endsWith('_test');
  beforeAll(() => {
    if (!safeDb()) throw Error('Only a disposable local _test database is allowed');
    vi.stubEnv('INSTAGRAM_TOKEN_ENCRYPTION_KEY', 'd'.repeat(64));
    mock.send.mockImplementation(async () => ({ messageId: `meta-${randomUUID()}` }));
  });
  afterAll(async () => {
    if (safeDb()) await portalDb.portalMember.deleteMany({ where: { id: memberId } });
    await portalDb.$disconnect();
    vi.unstubAllEnvs();
  });
  it('claims each step once, retains published version across replies and cancels delayed sends on takeover', async () => {
    const connection = await portalDb.instagramConnection.create({ data: { member: { create: { id: memberId, email: `${memberId}@example.invalid` } }, instagramId: accountId, metaSubjectIdHash: `test-${suffix}`, username: 'flow_test', encryptedToken: sealToken('token', memberId), expiresAt: new Date(Date.now() + 86400_000), authorizedAt: new Date(Date.now() - 120_000), grantedScopes: [...INSTAGRAM_AUTOMATION_SCOPES], webhookSubscribed: true, automationEnabled: true } });
    const graph = flowTemplates[1].graph;
    const flow = await portalDb.flowAutomation.create({ data: { connectionId: connection.id, title: 'test', draft: graph as Prisma.InputJsonValue } });
    const original = await portalDb.flowVersion.create({ data: { automationId: flow.id, number: 1, graph: graph as Prisma.InputJsonValue } });
    await portalDb.flowAutomation.update({ where: { id: flow.id }, data: { enabled: true, publishedVersionId: original.id } });
    async function send(externalId: string, text: string, senderId = '9234', age = 20_000, mediaId: string | null = null) {
      await ingestInstagramAutomationEvent({ accountId, kind: 'DM', externalId, senderId, mediaId, text, occurredAt: new Date(Date.now() - age), deleted: false });
      return portalDb.instagramAutomationEvent.findUniqueOrThrow({ where: { connectionId_kind_externalId: { connectionId: connection.id, kind: 'DM', externalId } } });
    }
    const first = await send('initial-mid', 'Info por favor');
    expect(first.status).toBe('QUEUED');
    await Promise.all([processInstagramAutomationEvent(first.id), processInstagramAutomationEvent(first.id)]);
    expect(mock.send).toHaveBeenCalledTimes(1);
    const run = await portalDb.flowRun.findUniqueOrThrow({ where: { sourceEventId: first.id } });
    expect(run.status).toBe('WAITING');
    // A new version cannot mutate an already waiting run.
    const update = await portalDb.flowVersion.create({ data: { automationId: flow.id, number: 2, graph: newFlowGraph() as Prisma.InputJsonValue } });
    await portalDb.flowAutomation.update({ where: { id: flow.id }, data: { publishedVersionId: update.id } });
    const reply = await send('reply-mid', 'precio', '9234', 10_000);
    await processInstagramAutomationEvent(reply.id);
    const active = await portalDb.flowRun.findUniqueOrThrow({ where: { id: run.id } });
    expect(active.versionId).toBe(original.id);
    expect(active.status).toBe('READY');
    expect(active.currentNode).toBe('price');
    await Promise.all([executeFlowRun(run.id, active.sequence), executeFlowRun(run.id, active.sequence)]);
    expect(mock.send).toHaveBeenCalledTimes(2);
    expect((await portalDb.flowRun.findUniqueOrThrow({ where: { id: run.id } })).status).toBe('COMPLETED');
    const contact = await portalDb.flowContact.findFirstOrThrow({ where: { connectionId: connection.id, instagramScopedId: '9234' }, include: { messages: true } });
    expect(contact.messages.filter(message => message.direction === 'OUT')).toHaveLength(2);

    const delay = { ...newFlowGraph(), trigger: { ...newFlowGraph().trigger, keyword: 'demora' }, nodes: [{ id: 'welcome', type: 'message', text: 'Esperá', next: 'delay' }, { id: 'delay', type: 'delay', minutes: 1, next: 'finish' }, { id: 'finish', type: 'message', text: 'Listo', next: null }] };
    const scheduled = await portalDb.flowAutomation.create({ data: { connectionId: connection.id, title: 'demora', draft: delay as Prisma.InputJsonValue } });
    const version = await portalDb.flowVersion.create({ data: { automationId: scheduled.id, number: 1, graph: delay as Prisma.InputJsonValue } });
    await portalDb.flowAutomation.update({ where: { id: scheduled.id }, data: { enabled: true, publishedVersionId: version.id } });
    const later = await send('delay-mid', 'demora', '9876');
    await processInstagramAutomationEvent(later.id);
    const laterRun = await portalDb.flowRun.findUniqueOrThrow({ where: { sourceEventId: later.id } });
    await executeFlowRun(laterRun.id, laterRun.sequence);
    const waiting = await portalDb.flowRun.findUniqueOrThrow({ where: { id: laterRun.id } });
    expect(waiting.status).toBe('DELAYED');
    const contact2 = await portalDb.flowContact.findFirstOrThrow({ where: { connectionId: connection.id, instagramScopedId: '9876' } });
    await portalDb.flowContact.update({ where: { id: contact2.id }, data: { automationPaused: true } });
    await portalDb.flowRun.update({ where: { id: waiting.id }, data: { dueAt: new Date(Date.now() - 1000) } });
    expect(await executeFlowRun(waiting.id, waiting.sequence)).toBe('UNAVAILABLE');
    expect(mock.send).toHaveBeenCalledTimes(3);
    expect((await portalDb.flowRun.findUniqueOrThrow({ where: { id: waiting.id } })).status).toBe('CANCELLED');

    const links = [{ title: 'Ver catálogo', url: 'https://example.test/catalog' }, { title: 'Comprar', url: 'https://example.test/shop' }];
    const storyGraph = { ...newFlowGraph(), trigger: { ...newFlowGraph().trigger, storyReply: true, mode: 'emoji', keyword: '' }, nodes: [{ id: 'welcome', type: 'message', text: 'Gracias por responder!', next: null, urlButtons: links }] };
    const story = await portalDb.flowAutomation.create({ data: { connectionId: connection.id, title: 'Historia', draft: storyGraph as Prisma.InputJsonValue } });
    const storyVersion = await portalDb.flowVersion.create({ data: { automationId: story.id, number: 1, graph: storyGraph as Prisma.InputJsonValue } });
    await portalDb.flowAutomation.update({ where: { id: story.id }, data: { enabled: true, publishedVersionId: storyVersion.id } });
    const storyEvent = await send('story-mid', '🔥', '9877', 10_000, '55555');
    expect(storyEvent.status).toBe('QUEUED');
    await Promise.all([processInstagramAutomationEvent(storyEvent.id), processInstagramAutomationEvent(storyEvent.id)]);
    expect(mock.send).toHaveBeenCalledTimes(4);
    expect(mock.send).toHaveBeenLastCalledWith('token', accountId, { id: '9877' }, 'Respuesta automática: Gracias por responder!', undefined, links, 'INSTAGRAM');
    const ordinaryEmoji = await send('normal-emoji-mid', '🔥', '9878');
    expect(ordinaryEmoji.status).toBe('RECEIVED');

    const beforeArchive = await send('archive-test-mid', 'demora', '9842');
    await processInstagramAutomationEvent(beforeArchive.id);
    const archiveRun = await portalDb.flowRun.findUniqueOrThrow({ where: { sourceEventId: beforeArchive.id } });
    await executeFlowRun(archiveRun.id, archiveRun.sequence);
    const pending = await portalDb.flowRun.findUniqueOrThrow({ where: { id: archiveRun.id } });
    expect(pending.status).toBe('DELAYED');
    const currentFlow = await portalDb.flowAutomation.findUniqueOrThrow({ where: { id: scheduled.id } });
    await portalDb.$transaction(tx => setAutomationArchived(tx, connection.id, scheduled.id, true, currentFlow.updatedAt.toISOString()));
    const archived = await portalDb.flowAutomation.findUniqueOrThrow({ where: { id: scheduled.id } });
    expect(archived.archivedAt).toBeInstanceOf(Date);
    expect(archived.enabled).toBe(false);
    expect((await portalDb.flowRun.findUniqueOrThrow({ where: { id: pending.id } })).status).toBe('CANCELLED');
    expect(await executeFlowRun(pending.id, pending.sequence)).toBe('UNAVAILABLE');
    const whileArchived = await send('archived-mid', 'demora', '9843');
    expect(whileArchived.status).toBe('RECEIVED');
    await portalDb.$transaction(tx => setAutomationArchived(tx, connection.id, scheduled.id, false, archived.updatedAt.toISOString()));
    const restored = await portalDb.flowAutomation.findUniqueOrThrow({ where: { id: scheduled.id } });
    expect(restored.archivedAt).toBeNull();
    expect(restored.enabled).toBe(false);
    expect(restored.publishedVersionId).toBe(version.id);
    expect(await portalDb.flowRun.count({ where: { automationId: scheduled.id } })).toBe(2);
    expect(mock.send).toHaveBeenCalledTimes(5);

    const nextGraph = { ...newFlowGraph('COMMENT'), trigger: { ...newFlowGraph('COMMENT').trigger, nextPost: true, mode: 'any' as const } };
    const nextFlow = await portalDb.flowAutomation.create({ data: { connectionId: connection.id, title: 'Próxima publicación', draft: nextGraph as Prisma.InputJsonValue } });
    const nextVersion = await portalDb.flowVersion.create({ data: { automationId: nextFlow.id, number: 1, graph: nextGraph as Prisma.InputJsonValue, createdAt: new Date(Date.now() - 45_000) } });
    await portalDb.flowAutomation.update({ where: { id: nextFlow.id }, data: { enabled: true, publishedVersionId: nextVersion.id } });
    expect(await hasPendingNextPost(portalDb, connection.id)).toBe(true);
    mock.nextPost.mockResolvedValue('4001');
    mock.validateComment.mockResolvedValue(new Date(Date.now() - 5_000));
    async function comment(id: string, mediaId: string) {
      await ingestInstagramAutomationEvent({ accountId, kind: 'COMMENT', externalId: id, senderId: '9251', mediaId, text: 'Hola', occurredAt: new Date(Date.now() - 5_000), deleted: false });
      return portalDb.instagramAutomationEvent.findUniqueOrThrow({ where: { connectionId_kind_externalId: { connectionId: connection.id, kind: 'COMMENT', externalId: id } } });
    }
    const unrelated = await comment('5001', '4002');
    expect(unrelated.status).toBe('QUEUED');
    await processInstagramAutomationEvent(unrelated.id);
    expect(mock.send).toHaveBeenCalledTimes(5);
    expect((await portalDb.flowAutomation.findUniqueOrThrow({ where: { id: nextFlow.id } })).nextMediaId).toBe('4001');
    expect(await hasPendingNextPost(portalDb, connection.id)).toBe(false);
    const matching = await comment('5002', '4001');
    expect(matching.status).toBe('QUEUED');
    await processInstagramAutomationEvent(matching.id);
    expect(mock.send).toHaveBeenCalledTimes(6);
    expect(mock.nextPost).toHaveBeenCalledTimes(1);
    expect(mock.send).toHaveBeenLastCalledWith('token', accountId, { comment_id: '5002' }, expect.any(String), undefined, undefined, 'INSTAGRAM');
    expect((await comment('5003', '4003')).status).toBe('SKIPPED');

    const liveGraph = { ...newFlowGraph('LIVE_COMMENT'), trigger: { ...newFlowGraph('LIVE_COMMENT').trigger, keyword: 'info' } };
    const live = await portalDb.flowAutomation.create({ data: { connectionId: connection.id, title: 'Respuesta en vivo', draft: liveGraph as Prisma.InputJsonValue } });
    const liveVersion = await portalDb.flowVersion.create({ data: { automationId: live.id, number: 1, graph: liveGraph as Prisma.InputJsonValue } });
    await portalDb.flowAutomation.update({ where: { id: live.id }, data: { enabled: true, publishedVersionId: liveVersion.id } });
    // An ordinary rule with the same keyword must never intercept live replies.
    await portalDb.instagramAutomationRule.create({ data: { connectionId: connection.id, kind: 'COMMENT', keyword: 'info', responseText: 'No es la respuesta del vivo', enabled: true } });
    const liveAt = new Date(Date.now() - 5_000);
    const liveInput = { accountId, kind: 'LIVE_COMMENT' as const, externalId: '6001', senderId: '9261', mediaId: '4001', text: 'Info por favor', occurredAt: liveAt, deleted: false };
    await ingestInstagramAutomationEvent(liveInput);
    const liveEvent = await portalDb.instagramAutomationEvent.findUniqueOrThrow({ where: { connectionId_kind_externalId: { connectionId: connection.id, kind: 'LIVE_COMMENT', externalId: '6001' } } });
    expect(liveEvent.status).toBe('QUEUED');
    const commentValidationCalls = mock.validateComment.mock.calls.length;
    await Promise.all([processInstagramAutomationEvent(liveEvent.id), processInstagramAutomationEvent(liveEvent.id)]);
    expect(mock.send).toHaveBeenCalledTimes(7);
    expect(mock.send).toHaveBeenLastCalledWith('token', accountId, { comment_id: '6001' }, expect.stringContaining('Gracias por tu interés'), undefined, undefined, 'INSTAGRAM');
    expect(mock.publicReply).not.toHaveBeenCalled();
    expect(mock.validateComment).toHaveBeenCalledTimes(commentValidationCalls);
    const liveRun = await portalDb.flowRun.findUniqueOrThrow({ where: { sourceEventId: liveEvent.id } });
    expect(liveRun.automationId).toBe(live.id);
    expect(liveRun.participantId).toBeNull();
    expect(liveRun.status).toBe('COMPLETED');
    expect(await portalDb.flowContact.count({ where: { connectionId: connection.id, instagramScopedId: liveInput.senderId } })).toBe(0);
    // A queued notification may age out before dispatch. Recheck both event and run.
    const stale = await portalDb.instagramAutomationEvent.create({ data: { connectionId: connection.id, kind: 'LIVE_COMMENT', externalId: '6002', senderId: liveInput.senderId, mediaId: liveInput.mediaId, text: liveInput.text, status: 'QUEUED', authorizationAt: connection.authorizedAt, occurredAt: new Date(Date.now() - INSTAGRAM_LIVE_COMMENT_WINDOW_MS - 1000) } });
    await processInstagramAutomationEvent(stale.id);
    expect(mock.send).toHaveBeenCalledTimes(7);

    const oldEvent = await portalDb.instagramAutomationEvent.create({ data: { connectionId: connection.id, kind: 'LIVE_COMMENT', externalId: '6003', senderId: liveInput.senderId, mediaId: liveInput.mediaId, text: liveInput.text, status: 'PROCESSING', authorizationAt: connection.authorizedAt, occurredAt: stale.occurredAt } });
    const oldRun = await portalDb.flowRun.create({ data: { automationId: live.id, versionId: liveVersion.id, connectionId: connection.id, sourceEventId: oldEvent.id, currentEventId: oldEvent.id, authorizationAt: connection.authorizedAt, lastInteractionAt: stale.occurredAt, currentNode: liveGraph.start, lastText: liveInput.text } });
    const queuedRuns = mock.queueRun.mock.calls.length;
    await maintainFlowRuns();
    expect((await portalDb.flowRun.findUniqueOrThrow({ where: { id: oldRun.id } })).status).toBe('CANCELLED');
    expect((await portalDb.instagramAutomationEvent.findUniqueOrThrow({ where: { id: oldEvent.id } })).status).toBe('SKIPPED');
    expect(mock.queueRun).toHaveBeenCalledTimes(queuedRuns);
    expect(await executeFlowRun(oldRun.id, oldRun.sequence)).toBe('UNAVAILABLE');
    expect(mock.send).toHaveBeenCalledTimes(7);

    // Reauthorization to Unified Login must invalidate queued legacy events
    // and select the provider-specific endpoint for new executions.
    const authorizationAt = new Date(Date.now() - 1000);
    const unified = await portalDb.instagramConnection.update({ where: { id: connection.id }, data: { loginType: 'UNIFIED', authorizedAt: authorizationAt, grantedScopes: ['instagram_basic', 'instagram_manage_messages', 'instagram_manage_comments'], encryptedToken: sealToken('unified-token', memberId) } });
    const fresh = { accountId, kind: 'LIVE_COMMENT' as const, externalId: '6004', senderId: '9262', mediaId: '4002', text: 'info', occurredAt: new Date(), deleted: false };
    expect(await ingestInstagramAutomationEvent(fresh)).toBe('ignored');
    expect(await ingestInstagramAutomationEvent(fresh, 'UNIFIED')).toBe('queued');
    const unifiedEvent = await portalDb.instagramAutomationEvent.findUniqueOrThrow({ where: { connectionId_kind_externalId: { connectionId: unified.id, kind: 'LIVE_COMMENT', externalId: fresh.externalId } } });
    expect(await processInstagramAutomationEvent(unifiedEvent.id)).toBe('SENT');
    expect(mock.send).toHaveBeenLastCalledWith('unified-token', accountId, { comment_id: fresh.externalId }, expect.stringContaining('Gracias por tu interés'), undefined, undefined, 'UNIFIED');
    expect(mock.send).toHaveBeenCalledTimes(8);

  });
});
