import type { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { portalDb } from './portal';
import { openToken } from './portal-crypto';
import { instagramKeywordCandidates } from './instagram-keywords';
import { instagramAutomatedReply, instagramMessagingWindowOpen, normalizeInstagramKeyword, validInstagramAutomatedReplyText, INSTAGRAM_LIVE_COMMENT_WINDOW_MS, type InstagramAutomationKind, type InstagramInboundEvent } from './instagram-automation-events';
import { InstagramMessagingError, sendInstagramMessage, sendInstagramCommentReply } from './instagram-messaging-api';
import { validateInstagramComment } from './instagram-comment-validation';
import { contactAutomationPaused, contactKey, recordFlowOutgoing } from './flow-contacts';
import { applyFlowTag, matchesContactCondition, pickFlowPath, validateFlowGraph, type FlowGraph } from './flow-engine-graph';
import { captureContactField } from './flow-contact-fields';
import { trackFlowButtons } from './flow-link-tracking';
import { queueFlowRun } from './flow-engine-queue';
import { resolveFlowAnswer, resolveFlowIntent, resolveFlowProduct } from './flow-ai';
import { findNextFlowPost } from './flow-next-post';
import { hasInstagramBasicScope, hasInstagramMessagingScope, hasInstagramCommentsScope } from './instagram-login';

const ownerInclude = { member: { select: { disabled: true, reviewExpiresAt: true, reviewTokenHash: true } } } as const;
const eventInclude = { connection: { include: ownerInclude } } as const;
const runInclude = { automation: true, version: true, connection: { include: ownerInclude } } as const;
type Run = Prisma.FlowRunGetPayload<{ include: typeof runInclude }>;
type Event = Prisma.InstagramAutomationEventGetPayload<{ include: typeof eventInclude }>;
type Connection = Event['connection'];
type Inbound = Pick<InstagramInboundEvent, 'kind' | 'text' | 'senderId' | 'mediaId' | 'occurredAt'>;
type SendResult = 'SENT' | 'UNAVAILABLE' | 'FAILED' | 'UNCERTAIN';
const activeRunStatuses = ['READY', 'WAITING', 'DELAYED', 'PROCESSING'];

function automationKind(kind: string): kind is InstagramAutomationKind {
  return kind === 'DM' || kind === 'COMMENT' || kind === 'LIVE_COMMENT';
}

export function matchesFlowTrigger(trigger: FlowGraph['trigger'], event: Pick<Inbound, 'kind' | 'text' | 'mediaId'>): boolean {
  if (trigger.nextPost || trigger.kind !== event.kind || (trigger.storyReply && !event.mediaId) || (trigger.mediaId && trigger.mediaId !== event.mediaId)) return false;
  if (!event.text?.trim()) return false;
  if (trigger.mode === 'any') return true;
  if (trigger.mode === 'intent') return false;
  if (trigger.mode === 'emoji') return !/[\p{L}\p{N}]/u.test(event.text) && /[\p{Extended_Pictographic}\p{Regional_Indicator}]/u.test(event.text);
  if ((trigger.storyReply || trigger.mode === 'smart') && trigger.keyword.includes(',')) {
    const terms = trigger.keyword.split(',').map(keyword => keyword.trim()).filter(Boolean);
    return (trigger.mode === 'smart' && !trigger.storyReply && instagramKeywordCandidates(event.text).includes(normalizeInstagramKeyword(trigger.keyword))) ||
      terms.some(keyword => matchesFlowTrigger({ ...trigger, keyword }, event));
  }
  const value = normalizeInstagramKeyword(event.text);
  const term = normalizeInstagramKeyword(trigger.keyword);
  switch (trigger.mode) {
    case 'exact': return term === value;
    case 'smart': return instagramKeywordCandidates(event.text).includes(term);
    case 'contains': return value.includes(term);
    case 'starts': return value.startsWith(term);
    case 'word': return /[\p{L}\p{N}]/u.test(term) && ` ${value.replace(/[^\p{L}\p{N}]+/gu, ' ')} `.includes(` ${term.replace(/[^\p{L}\p{N}]+/gu, ' ')} `);
    default: return false;
  }
}

function activeConnection(connection: Connection, kind: string, now: Date) {
  return connection.automationEnabled && connection.webhookSubscribed && connection.expiresAt > now && !connection.member.disabled &&
    (!connection.member.reviewExpiresAt || Boolean(connection.member.reviewTokenHash && connection.member.reviewExpiresAt > now)) &&
    hasInstagramBasicScope(connection.grantedScopes, connection.loginType) && hasInstagramMessagingScope(connection.grantedScopes, connection.loginType) &&
    (kind === 'DM' || hasInstagramCommentsScope(connection.grantedScopes, connection.loginType));
}

async function lockOwner(tx: Prisma.TransactionClient, memberId: string) {
  return (await tx.portalMember.updateMany({ where: { id: memberId, disabled: false, OR: [{ reviewExpiresAt: null }, { reviewExpiresAt: { gt: new Date() }, reviewTokenHash: { not: null } }] }, data: { loginAttempts: { increment: 0 } } })).count > 0;
}

async function publishedFlows(tx: Prisma.TransactionClient, connectionId: string) {
  const automations = await tx.flowAutomation.findMany({ where: { connectionId, enabled: true, archivedAt: null, publishedVersionId: { not: null } }, include: { publishedVersion: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 50 });
  return automations.flatMap(automation => {
    if (!automation.publishedVersion || automation.publishedVersion.automationId !== automation.id) return [];
    const { graph } = validateFlowGraph(automation.publishedVersion.graph);
    if (!graph) return [];
    const resolvedGraph = graph.trigger.nextPost && automation.nextMediaId ? { ...graph, trigger: { ...graph.trigger, nextPost: false, mediaId: automation.nextMediaId } } : graph;
    return [{ automationId: automation.id, versionId: automation.publishedVersion.id, activatedAt: automation.publishedVersion.createdAt, graph: resolvedGraph }];
  });
}

export function chooseFlow<T extends { graph: FlowGraph }>(flows: T[], event: Pick<Inbound, 'kind' | 'text' | 'mediaId'>, intent: string | null = null) {
  const matching = flows.filter(flow => matchesFlowTrigger(flow.graph.trigger, event));
  const semantic = intent ? flows.filter(flow => flow.graph.trigger.kind === 'DM' && flow.graph.trigger.mode === 'intent' && flow.graph.trigger.keyword === intent && (!flow.graph.trigger.storyReply || Boolean(event.mediaId)) && (!flow.graph.trigger.mediaId || flow.graph.trigger.mediaId === event.mediaId)) : [];
  const ranked = [...matching, ...semantic].map(flow => {
    const trigger = flow.graph.trigger;
    // Specific story/media triggers and explicit matches beat broad fallbacks.
    const location = trigger.mediaId ? 6 : trigger.storyReply ? 3 : 0;
    const mode = trigger.mode === 'any' ? 0 : trigger.mode === 'intent' ? 1 : 2;
    const rank = event.kind !== 'DM' ? mode * 3 + (trigger.mediaId ? 1 : 0) : location + mode;
    return { flow, rank, exact: trigger.mode === 'exact' ? 1 : 0 };
  });
  ranked.sort((a, b) => b.rank - a.rank || b.exact - a.exact);
  return ranked[0]?.flow ?? null;
}

async function ongoingRun(tx: Prisma.TransactionClient, connectionId: string, participantId: string, authorizationAt?: Date) {
  return tx.flowRun.findFirst({ where: { connectionId, participantId, ...(authorizationAt ? { authorizationAt } : {}), status: { in: activeRunStatuses } }, orderBy: { createdAt: 'desc' } });
}

/** Database-only ingestion check. Expensive intent selection occurs in QStash worker. */
export async function flowCandidate(tx: Prisma.TransactionClient, connectionId: string, event: Inbound) {
  if (!event.text?.trim()) return false;
  if (event.kind === 'DM' && await ongoingRun(tx, connectionId, event.senderId)) return true;
  const flows = await publishedFlows(tx, connectionId);
  return Boolean(chooseFlow(flows, event) || flows.some(flow => flow.graph.trigger.nextPost && event.kind === 'COMMENT' && event.mediaId && event.occurredAt >= flow.activatedAt && matchesFlowTrigger({ ...flow.graph.trigger, nextPost: false }, event)) || (event.kind === 'DM' && event.text && flows.some(flow => flow.graph.trigger.kind === 'DM' && flow.graph.trigger.mode === 'intent')));
}

async function legacyMatch(tx: Prisma.TransactionClient, event: Event) {
  if (!event.text || event.kind === 'LIVE_COMMENT') return false;
  const keywords = instagramKeywordCandidates(event.text);
  return keywords.length > 0 && Boolean(await tx.instagramAutomationRule.findFirst({ where: { connectionId: event.connectionId, kind: event.kind, keyword: { in: keywords } }, select: { id: true } }));
}

function eventAllowed(event: Event, now: Date) {
  return automationKind(event.kind) && activeConnection(event.connection, event.kind, now) && event.senderId &&
    event.authorizationAt.getTime() === event.connection.authorizedAt.getTime() && event.occurredAt >= event.authorizationAt &&
    instagramMessagingWindowOpen(event.kind, event.occurredAt, now) &&
    (event.kind !== 'LIVE_COMMENT' || Boolean(event.mediaId && /^\d{1,32}$/.test(event.mediaId) && /^\d{1,32}$/.test(event.externalId)));
}

/** Existing explicit rules take precedence over a new trigger; a waiting run consumes the reply instead. */
export async function processFlowEvent(eventId: string): Promise<SendResult | null> {
  const initial = await portalDb.instagramAutomationEvent.findUnique({ where: { id: eventId }, include: eventInclude });
  if (!initial) return null;
  if (initial.status !== 'QUEUED') {
    const retry = await portalDb.flowRun.findUnique({ where: { currentEventId: eventId }, select: { id: true, status: true, sequence: true, dueAt: true } });
    if (retry?.status === 'READY' || retry?.status === 'DELAYED') {
      if (initial.kind === 'LIVE_COMMENT' && !eventAllowed(initial, new Date())) {
        await executeFlowRun(retry.id, retry.sequence);
        return 'UNAVAILABLE';
      }
      await queueFlowRun(retry.id, retry.sequence, retry.dueAt ?? new Date());
      return 'UNAVAILABLE';
    }
    return null;
  }
  if (!eventAllowed(initial, new Date()) || !initial.text?.trim()) return null;
  const flowSnapshot = await publishedFlows(portalDb, initial.connectionId);
  const pendingNextPost = initial.kind === 'COMMENT' && initial.mediaId && !await legacyMatch(portalDb, initial) ? flowSnapshot.find(flow => flow.graph.trigger.nextPost && initial.occurredAt > flow.activatedAt && matchesFlowTrigger({ ...flow.graph.trigger, nextPost: false }, { kind: 'COMMENT', text: initial.text, mediaId: initial.mediaId })) : undefined;
  let nextMediaId: string | null = null;
  if (pendingNextPost) {
    try { nextMediaId = await findNextFlowPost(openToken(initial.connection.encryptedToken, initial.connection.memberId), initial.connection.instagramId, pendingNextPost.activatedAt, initial.occurredAt, initial.connection.loginType); } catch { /* No verified match. */ }
  }
  let intent: string | null = null;
  if (initial.kind === 'DM' && initial.text && initial.senderId && !await ongoingRun(portalDb, initial.connectionId, initial.senderId, initial.authorizationAt) && !flowSnapshot.some(flow => flow.graph.trigger.mode !== 'any' && matchesFlowTrigger(flow.graph.trigger, { kind: 'DM', text: initial.text, mediaId: initial.mediaId })) && !await legacyMatch(portalDb, initial)) {
    const candidates = [...new Set(flowSnapshot.filter(flow => flow.graph.trigger.kind === 'DM' && flow.graph.trigger.mode === 'intent').map(flow => flow.graph.trigger.keyword))];
    if (candidates.length) {
      const eligible = await portalDb.instagramAutomationEvent.findFirst({ where: { id: initial.id, status: 'QUEUED', authorizationAt: initial.authorizationAt }, include: eventInclude });
      if (eligible?.senderId && eligible.text === initial.text && eventAllowed(eligible, new Date()) && !await contactAutomationPaused(portalDb, eligible.connectionId, eligible.senderId, eligible.authorizationAt)) {
        intent = await resolveFlowIntent(initial.connectionId, initial.text, candidates);
      }
    }
  }
  const claimed = await portalDb.$transaction(async tx => {
    if (!await lockOwner(tx, initial.connection.memberId)) return null;
    const event = await tx.instagramAutomationEvent.findUnique({ where: { id: eventId }, include: eventInclude });
    if (!event || event.status !== 'QUEUED' || !eventAllowed(event, new Date()) || !event.text?.trim()) return null;
    const participantId = event.kind === 'DM' ? event.senderId : null;
    if (participantId && await contactAutomationPaused(tx, event.connectionId, participantId, event.authorizationAt)) return null;
    let current = participantId ? await ongoingRun(tx, event.connectionId, participantId, event.authorizationAt) : null;
    if (current && current.status !== 'PROCESSING' && !instagramMessagingWindowOpen('DM', current.lastInteractionAt, new Date())) {
      await tx.flowRun.update({ where: { id: current.id }, data: { status: 'CANCELLED', currentNode: null, dueAt: null, lastText: null } });
      current = null;
    }
    if (current) {
      if (current.status !== 'WAITING' || event.occurredAt <= current.lastInteractionAt) {
        await tx.instagramAutomationEvent.updateMany({ where: { id: eventId, status: 'QUEUED' }, data: { status: 'RECEIVED' } });
        return { suppressed: true } as const;
      }
      const version = await tx.flowVersion.findUnique({ where: { id: current.versionId }, include: { automation: true } });
      const parsed = validateFlowGraph(version?.graph);
      const wait = parsed.graph?.nodes.find(node => node.id === current.currentNode);
      if (!version?.automation.enabled || version.automation.archivedAt || wait?.type !== 'wait' || !wait.next) {
        await tx.flowRun.update({ where: { id: current.id }, data: { status: 'CANCELLED', currentNode: null, lastText: null } });
        return null;
      }
      if (wait.field && event.text) {
        const captured = captureContactField(wait.field, event.text);
        if (!captured) {
          await tx.instagramAutomationEvent.update({ where: { id: eventId }, data: { status: 'RECEIVED', errorCode: 'invalid_contact_field' } });
          await tx.flowRun.update({ where: { id: current.id }, data: { lastInteractionAt: event.occurredAt } });
          return { suppressed: true } as const;
        }
        const contact = await tx.flowContact.findUnique({ where: contactKey(event.connectionId, participantId!, event.authorizationAt) });
        if (contact) {
          const fields = contact.fields && typeof contact.fields === 'object' && !Array.isArray(contact.fields) ? contact.fields : {};
          if (Object.hasOwn(fields, captured.key) || Object.keys(fields).length < 100) await tx.flowContact.update({ where: { id: contact.id }, data: { fields: { ...fields, [captured.key]: captured.value } } });
          else {
            await tx.instagramAutomationEvent.update({ where: { id: eventId }, data: { status: 'RECEIVED', errorCode: 'contact_field_limit' } });
            await tx.flowRun.update({ where: { id: current.id }, data: { status: 'CANCELLED', lastText: null, currentNode: null } });
            return { suppressed: true } as const;
          }
        }
      }
      await tx.instagramAutomationEvent.update({ where: { id: eventId }, data: { status: 'PROCESSING' } });
      const resumed = await tx.flowRun.update({ where: { id: current.id }, data: { status: 'READY', currentEventId: eventId, currentNode: wait.next, lastText: event.text, lastInteractionAt: event.occurredAt } });
      return { id: resumed.id, sequence: resumed.sequence };
    }
    if (await legacyMatch(tx, event)) return null;
    if (pendingNextPost && nextMediaId && initial.authorizationAt.getTime() === event.authorizationAt.getTime() && initial.mediaId === event.mediaId) {
      await tx.flowAutomation.updateMany({ where: { id: pendingNextPost.automationId, connectionId: event.connectionId, enabled: true, archivedAt: null, publishedVersionId: pendingNextPost.versionId, nextMediaId: null }, data: { nextMediaId } });
    }
    if (!automationKind(event.kind)) return null;
    const inbound = { kind: event.kind, text: event.text, mediaId: event.mediaId } as const;
    const selected = chooseFlow(await publishedFlows(tx, event.connectionId), inbound, intent);
    if (!selected) return null;
    const run = await tx.flowRun.create({ data: { automationId: selected.automationId, versionId: selected.versionId, connectionId: event.connectionId, sourceEventId: event.id, currentEventId: event.id, participantId, authorizationAt: event.authorizationAt, lastInteractionAt: event.occurredAt, currentNode: selected.graph.start, lastText: event.text } });
    await tx.instagramAutomationEvent.update({ where: { id: eventId }, data: { status: 'PROCESSING' } });
    return { id: run.id, sequence: run.sequence };
  });
  if (!claimed) return null;
  if (!('id' in claimed)) return 'UNAVAILABLE';
  return executeFlowRun(claimed.id!, claimed.sequence!);
}

async function runEligible(tx: Prisma.TransactionClient, run: Run) {
  const now = new Date();
  const event = await tx.instagramAutomationEvent.findUnique({ where: { id: run.currentEventId }, include: eventInclude });
  if (!event || event.status === 'DELETED' || event.connectionId !== run.connectionId || !run.automation.enabled || run.automation.archivedAt || run.automation.connectionId !== run.connectionId || run.version.automationId !== run.automationId ||
    run.authorizationAt.getTime() !== run.connection.authorizedAt.getTime() || !automationKind(event.kind) || !activeConnection(run.connection, event.kind, now) || !instagramMessagingWindowOpen(event.kind, run.lastInteractionAt, now)) return null;
  if (event.kind === 'LIVE_COMMENT' && (!eventAllowed(event, now) || validateFlowGraph(run.version.graph).graph?.trigger.kind !== 'LIVE_COMMENT' || run.sequence !== 0)) return null;
  if (event.kind === 'DM' && (!run.participantId || event.senderId !== run.participantId || await contactAutomationPaused(tx, run.connectionId, run.participantId, run.authorizationAt))) return null;
  if (event.kind !== 'DM' && run.participantId) return null;
  return event;
}

async function finishEvent(tx: Prisma.TransactionClient, run: Run, status: string, errorCode?: string) {
  await tx.instagramAutomationEvent.updateMany({ where: { id: run.currentEventId, status: 'PROCESSING' }, data: { status, ...(errorCode ? { errorCode } : {}) } });
}

async function stopRun(tx: Prisma.TransactionClient, run: Run, status: string, errorCode?: string) {
  await tx.flowRun.updateMany({ where: { id: run.id }, data: { status, currentNode: null, dueAt: null, lastText: null } });
  const isLive = validateFlowGraph(run.version.graph).graph?.trigger.kind === 'LIVE_COMMENT';
  await finishEvent(tx, run, status === 'CANCELLED' && isLive ? 'SKIPPED' : status === 'CANCELLED' || status === 'COMPLETED' ? 'RECEIVED' : status, errorCode);
}

async function claimStep(runId: string, sequence: number) {
  const initial = await portalDb.flowRun.findUnique({ where: { id: runId }, select: { connection: { select: { memberId: true } } } });
  if (!initial) return null;
  return portalDb.$transaction(async tx => {
    // Claim all side effects under the same owner lock as ingestion and revocation.
    if (!await lockOwner(tx, initial.connection.memberId)) return null;
    const run = await tx.flowRun.findUnique({ where: { id: runId }, include: runInclude });
    if (!run || run.sequence !== sequence || !['READY', 'DELAYED'].includes(run.status)) return null;
    if (run.dueAt && run.dueAt > new Date()) throw Error('flow_not_due');
    const graph = validateFlowGraph(run.version.graph).graph;
    const node = graph?.nodes.find(item => item.id === run.currentNode);
    const event = node ? await runEligible(tx, run) : null;
    if (!node || !event || graph?.trigger.kind !== event.kind) { await stopRun(tx, run, 'CANCELLED', 'flow_ineligible'); return null; }
    await tx.flowStepRun.create({ data: { runId, nodeId: node.id, sequence, status: 'PROCESSING' } });
    await tx.flowRun.update({ where: { id: runId }, data: { status: 'PROCESSING', dueAt: null } });
    return { run, event, graph: graph!, node };
  });
}

type StepClaim = NonNullable<Awaited<ReturnType<typeof claimStep>>>;

async function completeStep(claim: StepClaim, result: { status: string; next: string | null; wait?: boolean; dueAt?: Date; metaMessageId?: string; errorCode?: string; text?: string; publicReplyStatus?: string }) {
  const { run, node } = claim;
  return portalDb.$transaction(async tx => {
    if (!await lockOwner(tx, run.connection.memberId)) return null;
    const current = await tx.flowRun.findFirst({ where: { id: run.id, sequence: run.sequence, status: 'PROCESSING' }, include: runInclude });
    if (!current) return null;
    const event = await tx.instagramAutomationEvent.findUnique({ where: { id: run.currentEventId }, select: { status: true, senderId: true } });
    if (!event || event.status === 'DELETED' || (run.participantId && event.senderId !== run.participantId)) {
      await tx.flowStepRun.updateMany({ where: { runId: run.id, sequence: run.sequence }, data: { status: 'CANCELLED', errorCode: 'event_removed' } });
      await stopRun(tx, current, 'CANCELLED');
      return null;
    }
    await tx.flowStepRun.updateMany({ where: { runId: run.id, sequence: run.sequence, status: 'PROCESSING' }, data: { status: result.status, metaMessageId: result.metaMessageId, errorCode: result.errorCode } });
    if (result.text && run.participantId) await recordFlowOutgoing(tx, { connectionId: run.connectionId, senderId: run.participantId, authorizationAt: run.authorizationAt, sourceKey: `flow:${run.id}:${run.sequence}`, text: result.text, status: result.status, metaMessageId: result.metaMessageId, eventId: run.currentEventId });
    if (result.metaMessageId) await tx.instagramAutomationEvent.updateMany({ where: { id: run.currentEventId, status: { in: ['PROCESSING', 'SENT'] } }, data: { status: 'SENT', responseText: result.text, messageId: result.metaMessageId, ...(result.publicReplyStatus ? { publicReplyStatus: result.publicReplyStatus } : {}) } });
    if (result.status === 'FAILED' || result.status === 'UNCERTAIN' || result.status === 'CANCELLED') {
      await stopRun(tx, current, result.status, result.errorCode);
      return null;
    }
    if (!current.automation.enabled || current.automation.archivedAt) {
      await stopRun(tx, current, 'CANCELLED', 'automation_paused');
      return null;
    }
    if (!result.next && !result.wait) {
      await stopRun(tx, current, 'COMPLETED');
      return null;
    }
    const dueAt = result.dueAt ?? null;
    // Set waiting state together with completion of the preceding step. A fast
    // reply can arrive before a queued WAIT node would otherwise run.
    const nextWait = !dueAt && claim.graph.nodes.find(item => item.id === result.next && item.type === 'wait');
    const wait = Boolean(result.wait || nextWait);
    const status = wait ? 'WAITING' : dueAt ? 'DELAYED' : 'READY';
    if (wait) await finishEvent(tx, current, 'RECEIVED');
    if (nextWait) await tx.flowStepRun.create({ data: { runId: run.id, nodeId: nextWait.id, sequence: run.sequence + 1, status: 'WAITING' } });
    const updated = await tx.flowRun.update({ where: { id: run.id }, data: { status, currentNode: nextWait ? nextWait.id : result.wait ? node.id : result.next, sequence: { increment: nextWait ? 2 : 1 }, dueAt } });
    return status !== 'WAITING' ? { runId: updated.id, sequence: updated.sequence, dueAt: dueAt ?? new Date() } : null;
  });
}

async function currentSend(claim: StepClaim) {
  const run = await portalDb.flowRun.findFirst({ where: { id: claim.run.id, status: 'PROCESSING', sequence: claim.run.sequence }, include: runInclude });
  if (!run || run.connection.loginType !== claim.run.connection.loginType || run.connection.encryptedToken !== claim.run.connection.encryptedToken || !await runEligible(portalDb, run)) return false;
  return true;
}

async function performStep(claim: StepClaim): Promise<Parameters<typeof completeStep>[1]> {
  const { node, run, event, graph } = claim;
  if (node.type === 'wait') return { status: 'WAITING', next: null, wait: true };
  if (node.type === 'delay') return { status: 'SCHEDULED', next: node.next, dueAt: new Date(Date.now() + node.minutes * 60_000) };
  if (node.type === 'randomizer') {
    const identity = node.sticky && run.participantId ? `${run.authorizationAt.getTime()}:${run.participantId}` : run.id;
    const hash = createHash('sha256').update(`${run.automationId}:${node.id}:${identity}`).digest();
    return { status: 'COMPLETED', next: pickFlowPath(node, hash.readUInt32BE(0) / 0x100000000).next };
  }
  if (node.type === 'condition') {
    const contact = node.source && node.source !== 'message' && run.participantId ? await portalDb.flowContact.findUnique({ where: contactKey(run.connectionId, run.participantId, run.authorizationAt), select: { tags: true, fields: true } }) : null;
    const matched = !node.source || node.source === 'message' ? Boolean(run.lastText && instagramKeywordCandidates(run.lastText).includes(normalizeInstagramKeyword(node.value))) : matchesContactCondition(node, contact);
    return { status: 'COMPLETED', next: matched ? node.yes : node.no };
  }
  if (node.type === 'tag' || node.type === 'handoff' || node.type === 'close') {
    const changed = run.participantId && await portalDb.$transaction(async tx => {
      if (!await lockOwner(tx, run.connection.memberId)) return false;
      const current = await tx.flowRun.findFirst({ where: { id: run.id, status: 'PROCESSING', sequence: run.sequence }, include: runInclude });
      if (!current || !await runEligible(tx, current)) return false;
      const contact = await tx.flowContact.findUnique({ where: contactKey(run.connectionId, run.participantId!, run.authorizationAt) });
      if (!contact) return false;
      await tx.flowContact.update({ where: { id: contact.id }, data: node.type === 'tag' ? { tags: applyFlowTag(contact.tags, node.tag, node.operation) } : node.type === 'close' ? { status: 'CLOSED', unread: false } : { automationPaused: true, status: 'OPEN', unread: true } });
      return true;
    });
    if (!changed) return { status: 'CANCELLED', next: null, errorCode: 'flow_ineligible' };
    return { status: 'COMPLETED', next: node.type === 'tag' ? node.next : null };
  }
  if (node.type === 'ai' && !await currentSend(claim)) return { status: 'CANCELLED', next: null, errorCode: 'flow_ineligible' };
  const answer = node.type === 'ai' ? (run.lastText ? await resolveFlowAnswer(run.connectionId, run.lastText) : null) : node.type === 'product' ? await resolveFlowProduct(run.connectionId, event.mediaId) : node.text;
  if (!answer || !validInstagramAutomatedReplyText(answer)) {
    if (node.type === 'ai' && node.fallback && await currentSend(claim)) return { status: 'COMPLETED', next: node.fallback, errorCode: 'answer_unavailable' };
    return { status: 'CANCELLED', next: null, errorCode: 'answer_unavailable' };
  }
  const text = instagramAutomatedReply(answer);
  let urlButtons = node.type === 'message' ? node.urlButtons : undefined;
  let token: string;
  try { token = openToken(run.connection.encryptedToken, run.connection.memberId); } catch { return { status: 'FAILED', next: null, errorCode: 'token_unavailable' }; }
  if (event.kind === 'COMMENT' && !await validateInstagramComment(event, token)) return { status: 'CANCELLED', next: null, errorCode: 'comment_not_eligible' };
  if (!await currentSend(claim)) return { status: 'CANCELLED', next: null, errorCode: 'flow_ineligible' };
  if (urlButtons?.some(button => button.trackClicks)) {
    urlButtons = await trackFlowButtons(run.connectionId, run.automationId, run.authorizationAt, urlButtons);
    if (!await currentSend(claim)) return { status: 'CANCELLED', next: null, errorCode: 'flow_ineligible' };
  }
  let metaMessageId: string;
  try {
    const recipient = event.kind === 'DM' ? { id: run.participantId! } : { comment_id: event.externalId };
    const quickReplies = node.type === 'message' ? node.quickReplies : undefined;
    ({ messageId: metaMessageId } = await sendInstagramMessage(token, run.connection.instagramId, recipient, text, quickReplies, urlButtons, run.connection.loginType));
  } catch (error) {
    return { status: error instanceof InstagramMessagingError && !error.uncertain ? 'FAILED' : 'UNCERTAIN', next: null, errorCode: 'send_failed', text };
  }
  let publicReplyStatus: string | undefined;
  if (event.kind === 'COMMENT' && graph.trigger.publicReply) {
    try {
      if (await currentSend(claim)) { await sendInstagramCommentReply(token, event.externalId, graph.trigger.publicReply, run.connection.loginType); publicReplyStatus = 'SENT'; }
      else publicReplyStatus = 'SKIPPED';
    } catch (error) { publicReplyStatus = error instanceof InstagramMessagingError && !error.uncertain ? 'FAILED' : 'UNCERTAIN'; }
  }
  return { status: 'SENT', next: node.next, metaMessageId, text, publicReplyStatus };
}

export async function executeFlowRun(runId: string, sequence: number): Promise<SendResult> {
  const claim = await claimStep(runId, sequence);
  if (!claim) {
    const retry = await portalDb.flowRun.findFirst({ where: { id: runId, sequence: { gt: sequence }, status: { in: ['READY', 'DELAYED'] } }, select: { id: true, sequence: true, dueAt: true } });
    if (retry) await queueFlowRun(retry.id, retry.sequence, retry.dueAt ?? new Date());
    return 'UNAVAILABLE';
  }
  let result: Awaited<ReturnType<typeof performStep>>;
  try { result = await performStep(claim); }
  catch { result = { status: 'UNCERTAIN', next: null, errorCode: 'uncertain_result' }; }
  const next = await completeStep(claim, result);
  if (next) await queueFlowRun(next.runId, next.sequence, next.dueAt);
  return result.status === 'SENT' || result.status === 'FAILED' || result.status === 'UNCERTAIN' ? result.status : 'UNAVAILABLE';
}

export async function maintainFlowRuns(now = new Date()) {
  const stale = new Date(now.getTime() - 10 * 60_000);
  await portalDb.flowStepRun.updateMany({ where: { status: 'PROCESSING', updatedAt: { lt: stale } }, data: { status: 'UNCERTAIN', errorCode: 'stale_claim' } });
  await portalDb.flowRun.updateMany({ where: { status: 'PROCESSING', updatedAt: { lt: stale } }, data: { status: 'UNCERTAIN', lastText: null, currentNode: null } });
  const expiredLive = new Date(now.getTime() - INSTAGRAM_LIVE_COMMENT_WINDOW_MS);
  // Live runs never wait for a response or schedule another send. Cancel stale
  // READY claims whose original event aged out before redispatching pending runs.
  const staleLiveWhere = { status: 'READY', lastInteractionAt: { lte: expiredLive }, version: { graph: { path: ['trigger', 'kind'], equals: 'LIVE_COMMENT' } } } satisfies Prisma.FlowRunWhereInput;
  const staleLive = await portalDb.flowRun.findMany({ where: staleLiveWhere, select: { id: true, connection: { select: { memberId: true } } }, take: 20 });
  for (const item of staleLive) await portalDb.$transaction(async tx => {
    if (!(await tx.portalMember.updateMany({ where: { id: item.connection.memberId }, data: { loginAttempts: { increment: 0 } } })).count) return;
    const run = await tx.flowRun.findFirst({ where: { id: item.id, ...staleLiveWhere }, include: runInclude });
    if (run) await stopRun(tx, run, 'CANCELLED', 'expired_window');
  });
  await portalDb.flowRun.updateMany({ where: { status: { in: ['READY', 'WAITING', 'DELAYED'] }, lastInteractionAt: { lt: new Date(now.getTime() - 24 * 3600000) } }, data: { status: 'CANCELLED', lastText: null, currentNode: null } });
  await portalDb.flowRun.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 30 * 86400000) } } });
  const runs = await portalDb.flowRun.findMany({ where: { OR: [{ status: 'READY' }, { status: 'DELAYED', dueAt: { lte: now } }], NOT: staleLiveWhere }, select: { id: true, sequence: true, dueAt: true }, take: 20, orderBy: { updatedAt: 'asc' } });
  await Promise.allSettled(runs.map(run => queueFlowRun(run.id, run.sequence, run.dueAt ?? now)));
}
