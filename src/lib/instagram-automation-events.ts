import { createHmac, timingSafeEqual } from 'node:crypto';

export type InstagramAutomationKind = 'DM' | 'COMMENT' | 'LIVE_COMMENT';
export const INSTAGRAM_LIVE_COMMENT_WINDOW_MS = 2 * 60_000;

export type InstagramInboundEvent = {
  accountId: string;
  kind: InstagramAutomationKind;
  externalId: string;
  senderId: string;
  mediaId: string | null;
  text: string | null;
  occurredAt: Date;
  deleted: boolean;
  // Used only by the pre-existing SmartBrew bot, never persisted for clients.
  username?: string;
};

type WebhookRecord = Record<string, unknown>;
const record = (value: unknown): WebhookRecord | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as WebhookRecord : undefined;

const numericId = (value: unknown): value is string => typeof value === 'string' && /^\d{1,32}$/.test(value);
const messageId = (value: unknown): value is string => typeof value === 'string' && /^[!-~]{1,512}$/.test(value);
const inputText = (value: unknown) => typeof value === 'string' && value.trim() && Buffer.byteLength(value, 'utf8') <= 16_384 ? value : null;
const asArray = (value: unknown): unknown[] => Array.isArray(value) ? value : [];

export function normalizeInstagramKeyword(text: string) {
  return text.trim().normalize('NFKC').toLowerCase();
}

export function validInstagramReplyText(text: unknown): text is string {
  return typeof text === 'string' && text.trim().length > 0 && Buffer.byteLength(text, 'utf8') <= 1000;
}

export const instagramAutomatedReply = (text: string) => `Respuesta automática: ${text.trim()}`;
export function validInstagramAutomatedReplyText(text: unknown): text is string {
  return validInstagramReplyText(text) && validInstagramReplyText(instagramAutomatedReply(text));
}

export function instagramMessagingWindowOpen(kind: InstagramAutomationKind, happenedAt: Date, now = new Date()) {
  const elapsed = now.getTime() - happenedAt.getTime();
  const window = kind === 'LIVE_COMMENT' ? INSTAGRAM_LIVE_COMMENT_WINDOW_MS : (kind === 'DM' ? 24 : 7 * 24) * 3600_000;
  return Number.isFinite(elapsed) && elapsed >= 0 && elapsed < window;
}

export function verifyInstagramWebhookSignature(raw: string | Buffer, signature: string | null, secret: string) {
  if (!secret || !signature || !/^sha256=[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac('sha256', secret).update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(signature.slice(7), 'hex'));
}

function webhookDate(value: unknown, now: Date) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) return null;
  // Meta uses epoch seconds for some comment webhooks and milliseconds for messages.
  const millis = value < 100_000_000_000 ? value * 1000 : value;
  const date = new Date(millis);
  return Number.isFinite(date.getTime()) && date <= now ? date : null;
}

function parseComment(accountId: string, entry: WebhookRecord, candidate: unknown, now: Date): InstagramInboundEvent | null {
  const change = record(candidate);
  const value = record(change?.value);
  const from = record(value?.from);
  const media = record(value?.media);
  const externalId = value?.id ?? value?.comment_id;
  const senderId = from?.id;
  const mediaId = media?.id;
  if ((change?.field !== 'comments' && change?.field !== 'live_comments') || !numericId(externalId) || !numericId(senderId) || !numericId(mediaId)) return null;
  const kind = change.field === 'live_comments' ? 'LIVE_COMMENT' : 'COMMENT';
  if (senderId === accountId || senderId === from?.self_ig_scoped_id || value?.is_deleted === true) return null;
  const occurredAt = webhookDate(entry.time, now);
  const text = inputText(value?.text);
  if (!occurredAt || !instagramMessagingWindowOpen(kind, occurredAt, now) || text === null) return null;
  return { accountId, kind, externalId, senderId, mediaId, text, occurredAt, deleted: false,
    username: typeof from?.username === 'string' ? from.username.slice(0, 100) : undefined };
}

function parseMessage(accountId: string, candidate: unknown, now: Date): InstagramInboundEvent | null {
  const item = record(candidate);
  const message = record(item?.message);
  const senderId = record(item?.sender)?.id;
  const recipientId = record(item?.recipient)?.id;
  const externalId = message?.mid;
  if (!message || !messageId(externalId) || !numericId(senderId) || recipientId !== accountId || senderId === accountId) return null;
  if (message.is_echo === true || message.is_self === true || message.is_self_reply === true) return null;
  const occurredAt = webhookDate(item?.timestamp, now);
  if (!occurredAt) return null;
  const deleted = message.is_deleted === true;
  if (deleted) return { accountId, kind: 'DM', externalId, senderId, mediaId: null, text: null, occurredAt, deleted };
  if (message.is_replay === true) return null;
  if (!instagramMessagingWindowOpen('DM', occurredAt, now)) return null;
  // Preserve a metadata-only inbound message in the human inbox for attachments;
  // attachments, URLs and unsupported payloads are never used to trigger automation.
  const storyId = record(record(message.reply_to)?.story)?.id;
  return { accountId, kind: 'DM', externalId, senderId, mediaId: numericId(storyId) ? storyId : null, text: message.is_unsupported === true ? null : inputText(message.text), occurredAt, deleted };
}

export function parseInstagramAutomationEvents(body: unknown, now = new Date()): InstagramInboundEvent[] {
  const events: InstagramInboundEvent[] = [];
  for (const item of Array.isArray(body) ? body : [body]) {
    const root = record(item);
    if (root?.object !== 'instagram') continue;
    for (const itemEntry of asArray(root.entry)) {
      const entry = record(itemEntry);
      if (!entry || !numericId(entry.id)) continue;
      // Instagram Login documentation includes direct field/value and the nested
      // changes envelope. Keep both without treating a payload's account ID as authoritative.
      const changes = entry.field ? [entry, ...asArray(entry.changes)] : asArray(entry.changes);
      for (const change of changes) {
        const entryChange = record(change);
        const event = entryChange?.field === 'messages'
          ? parseMessage(entry.id, entryChange.value, now)
          : parseComment(entry.id, entry, change, now);
        if (event) events.push(event);
      }
      for (const message of asArray(entry.messaging)) {
        const event = parseMessage(entry.id, message, now);
        if (event) events.push(event);
      }
    }
  }
  return events;
}

// Kept distinct from the tenant queue. The legacy bot must never accept an
// event intended for an arbitrary customer account.
export function legacyInstagramPayload(event: InstagramInboundEvent) {
  if (event.deleted || !event.text || event.kind === 'LIVE_COMMENT') return null;
  if (event.kind === 'COMMENT') return { type: 'comment' as const, data: { value: { id: event.externalId, text: event.text, media: { id: event.mediaId ?? undefined }, from: { id: event.senderId, username: event.username } } } };
  return { type: 'dm' as const, data: { sender: { id: event.senderId }, recipient: { id: event.accountId }, timestamp: event.occurredAt.getTime(), message: { mid: event.externalId, text: event.text } } };
}
