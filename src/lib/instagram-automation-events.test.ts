import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { INSTAGRAM_LIVE_COMMENT_WINDOW_MS, instagramMessagingWindowOpen, legacyInstagramPayload, normalizeInstagramKeyword, parseInstagramAutomationEvents, validInstagramAutomatedReplyText, verifyInstagramWebhookSignature } from './instagram-automation-events';

const now = new Date('2026-11-13T10:00:00Z');
const dm = { sender: { id: '101' }, recipient: { id: '201' }, timestamp: now.getTime(), message: { mid: 'actual-message-id', text: ' Info ' } };
const comment = { field: 'comments', value: { id: '701', text: 'INFO', media: { id: '801' }, from: { id: '101', username: 'visitor' } } };
const envelope = (entries: unknown[]) => ({ object: 'instagram', entry: entries });

describe('Instagram automation event parsing', () => {
  it('binds each message to the signed professional account and accepts the documented comment forms', () => {
    const events = parseInstagramAutomationEvents([
      envelope([{ id: '201', time: now.getTime(), messaging: [dm, { ...dm, recipient: { id: '202' } }] }]),
      envelope([{ id: '202', time: now.getTime() / 1000, ...comment }, { id: '203', time: now.getTime(), changes: [comment] }]),
    ], now);
    expect(events.map(event => [event.kind, event.accountId, event.externalId])).toEqual([
      ['DM', '201', 'actual-message-id'], ['COMMENT', '202', '701'], ['COMMENT', '203', '701'],
    ]);
    expect(events.map(event => event.occurredAt)).toEqual([now, now, now]);
    expect(normalizeInstagramKeyword(events[0].text!)).toBe('info');
  });

  it('ignores echoes, replay, self, missing IDs, future, expired and mismatched recipient events', () => {
    const events = parseInstagramAutomationEvents(envelope([{ id: '201', messaging: [
      { ...dm, sender: { id: '201' } },
      { ...dm, message: { ...dm.message, is_echo: true } },
      { ...dm, message: { ...dm.message, is_self: true } },
      { ...dm, message: { ...dm.message, is_replay: true } },
      { ...dm, message: { text: 'info' } },
      { ...dm, timestamp: now.getTime() + 10 },
      { ...dm, timestamp: now.getTime() - 24 * 3600_000 },
      { ...dm, recipient: { id: '202' } },
    ] }]), now);
    expect(events).toEqual([]);
  });

  it('receives a message deletion as a content-free tombstone even after the messaging window', () => {
    const [event] = parseInstagramAutomationEvents(envelope([{ id: '201', changes: [{ field: 'messages', value: {
      ...dm, timestamp: now.getTime() - 2 * 86400_000, message: { ...dm.message, is_deleted: true },
    } }] }]), now);
    expect(event).toMatchObject({ kind: 'DM', accountId: '201', deleted: true, text: null });
    expect(legacyInstagramPayload(event)).toBeNull();
  });

  it('allows metadata-only inbound messages for a human reply without retaining attachment data', () => {
    const [event] = parseInstagramAutomationEvents(envelope([{ id: '201', messaging: [{ ...dm, message: { mid: 'attachment', attachments: [{ payload: { url: 'sensitive' } }] } }] }]), now);
    expect(event).toMatchObject({ kind: 'DM', text: null, deleted: false });
    expect(JSON.stringify(event)).not.toContain('sensitive');
  });

  it('records the story identifier for a signed direct reply without retaining the story URL', () => {
    const [event] = parseInstagramAutomationEvents(envelope([{ id: '201', messaging: [{
      ...dm, message: { ...dm.message, reply_to: { story: { id: '802', url: 'private-story-url' } } },
    }] }]), now);
    expect(event).toMatchObject({ kind: 'DM', mediaId: '802', senderId: '101' });
    expect(JSON.stringify(event)).not.toContain('private-story-url');
  });

  it('rejects own comments and expired notifications; parses fresh live comments separately', () => {
    const live = { field: 'live_comments', value: { comment_id: '702', text: 'INFO', from: { id: '101' }, media: { id: '802' } } };
    const events = parseInstagramAutomationEvents(envelope([
      { id: '201', time: now.getTime(), changes: [{ ...comment, value: { ...comment.value, from: { id: '201' } } }, live] },
      { id: '201', time: (now.getTime() - 1000) / 1000, ...live },
      { id: '201', time: now.getTime() - INSTAGRAM_LIVE_COMMENT_WINDOW_MS, changes: [live] },
      { id: '201', time: now.getTime(), changes: [{ ...live, value: { ...live.value, from: { id: '201' } } }] },
      { id: '201', time: now.getTime() - 7 * 86400_000, changes: [comment] },
    ]), now);
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ kind: 'LIVE_COMMENT', accountId: '201', externalId: '702', mediaId: '802', senderId: '101', occurredAt: now });
    expect(events[1].occurredAt).toEqual(new Date(now.getTime() - 1000));
    expect(legacyInstagramPayload(events[0])).toBeNull();
    expect(instagramMessagingWindowOpen('LIVE_COMMENT', new Date(now.getTime() - INSTAGRAM_LIVE_COMMENT_WINDOW_MS), now)).toBe(false);
  });

  it('checks signature against exact bytes and enforces UTF-8 limits including automated disclosure', () => {
    const raw = Buffer.from('{"texto":"¡Hola!"}');
    const signature = `sha256=${createHmac('sha256', 'secret').update(raw).digest('hex')}`;
    expect(verifyInstagramWebhookSignature(raw, signature, 'secret')).toBe(true);
    expect(verifyInstagramWebhookSignature(Buffer.concat([raw, Buffer.from(' ')]), signature, 'secret')).toBe(false);
    expect(verifyInstagramWebhookSignature(raw, null, 'secret')).toBe(false);
    expect(validInstagramAutomatedReplyText('a'.repeat(970))).toBe(true);
    expect(validInstagramAutomatedReplyText('é'.repeat(500))).toBe(false);
    expect(instagramMessagingWindowOpen('COMMENT', new Date(now.getTime() - 7 * 86400_000), now)).toBe(false);
  });
});
