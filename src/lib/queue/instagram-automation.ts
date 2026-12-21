import { Client } from '@upstash/qstash';

function queueDestination() {
  if (!process.env.APP_URL) return null;
  try {
    const url = new URL('/api/queue/instagram-automation', process.env.APP_URL);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export function instagramAutomationQueueReady() {
  return Boolean(queueDestination() && process.env.QSTASH_TOKEN && process.env.QSTASH_CURRENT_SIGNING_KEY && process.env.QSTASH_NEXT_SIGNING_KEY);
}

export const validInstagramAutomationEventId = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9]{20,40}$/.test(id);

export async function enqueueInstagramAutomationEvent(eventId: string) {
  const url = queueDestination();
  if (!url || !instagramAutomationQueueReady() || !validInstagramAutomationEventId(eventId)) throw new Error('automation_queue_configuration');
  // No raw webhook data or credentials leave our database in the queue body.
  // QStash deduplication is an optimization; durable claims enforce at-most-once sends.
  await new Client({ token: process.env.QSTASH_TOKEN!, baseUrl: process.env.QSTASH_URL || undefined }).publishJSON({
    url,
    body: { eventId },
    deduplicationId: `ig_automation_${eventId}`,
    retries: 3,
    headers: process.env.VERCEL_AUTOMATION_BYPASS_SECRET ? { 'x-vercel-protection-bypass': process.env.VERCEL_AUTOMATION_BYPASS_SECRET } : undefined,
  });
}
