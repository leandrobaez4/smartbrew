import { Client } from '@upstash/qstash';
import { instagramAutomationQueueReady } from './queue/instagram-automation';

export async function queueFlowRun(runId: string, sequence: number, dueAt: Date) {
  if (!instagramAutomationQueueReady() || !process.env.APP_URL || !/^[a-z0-9]{20,40}$/.test(runId)) throw Error('flow_queue_configuration');
  await new Client({ token: process.env.QSTASH_TOKEN!, baseUrl: process.env.QSTASH_URL || undefined }).publishJSON({
    url: new URL('/api/queue/flow-run', process.env.APP_URL).href,
    body: { runId, sequence }, delay: Math.max(0, Math.ceil((dueAt.getTime() - Date.now()) / 1000)),
    deduplicationId: `flow_${runId}_${sequence}`, retries: 3,
    headers: process.env.VERCEL_AUTOMATION_BYPASS_SECRET ? { 'x-vercel-protection-bypass': process.env.VERCEL_AUTOMATION_BYPASS_SECRET } : undefined,
  });
}
