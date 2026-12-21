import { Client } from '@upstash/qstash';
import { createHash } from 'node:crypto';
import { legacyInstagramPayload, parseInstagramAutomationEvents } from '../instagram-automation-events';

export type InstagramJobType = 'comment' | 'dm';

export interface InstagramJobPayload {
  accountId: string;
  type: InstagramJobType;
  data: unknown;
  createdAt: string;
}

export function legacyInstagramJob(payload: unknown) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const value = payload as Partial<InstagramJobPayload>;
  if (!process.env.INSTAGRAM_ACCOUNT_ID || value.accountId !== process.env.INSTAGRAM_ACCOUNT_ID) return null;
  // Reuse the signed callback's event validation, including the recipient,
  // sender, IDs and time window, even when old jobs are delivered late.
  if (value.type !== 'comment' && value.type !== 'dm') return null;
  const occurredAt = Date.parse(value.createdAt || '');
  if (!Number.isFinite(occurredAt)) return null;
  const entry = value.type === 'comment'
    ? { id: value.accountId, time: occurredAt, changes: [{ field: 'comments', ...(value.data && typeof value.data === 'object' ? value.data : {}) }] }
    : { id: value.accountId, messaging: [value.data] };
  const [event] = parseInstagramAutomationEvents({ object: 'instagram', entry: [entry] });
  return event && !event.deleted ? legacyInstagramPayload(event) : null;
}

/** Enqueue only verified, legacy SmartBrew events; never execute inline. */
export async function enqueueInstagramJob(type: InstagramJobType, data: unknown, accountId: string, occurredAt = new Date()) {
  const qstashToken = process.env.QSTASH_TOKEN;
  const appUrl = process.env.APP_URL;
  const bypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  if (!qstashToken || !process.env.QSTASH_CURRENT_SIGNING_KEY || !process.env.QSTASH_NEXT_SIGNING_KEY || !appUrl) throw new Error('legacy_queue_configuration');
  const destinationUrl = new URL('/api/queue/instagram-process', appUrl);
  if (destinationUrl.protocol !== 'https:' || destinationUrl.username || destinationUrl.password) throw new Error('legacy_queue_configuration');
  const payload: InstagramJobPayload = { accountId, type, data, createdAt: occurredAt.toISOString() };
  const validated = legacyInstagramJob(payload);
  if (!validated) throw new Error('legacy_event_invalid');
  const externalId = validated.type === 'comment' ? validated.data.value.id : validated.data.message.mid;
  const dedupId = createHash('sha256').update(`${accountId}:${type}:${externalId}`).digest('hex');
  const response = await new Client({ token: qstashToken, baseUrl: process.env.QSTASH_URL || undefined }).publishJSON({
    url: destinationUrl.href,
    headers: bypassSecret ? { 'x-vercel-protection-bypass': bypassSecret } : undefined,
    body: payload,
    delay: '2s', retries: 3, deduplicationId: `ig_legacy_${dedupId}`,
  });
  return { success: true, driver: 'qstash', messageId: response.messageId };
}
