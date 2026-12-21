import { enqueueInstagramJob } from '../../../../lib/queue/instagram-queue';
import { ingestInstagramAutomationEvent } from '../../../../lib/instagram-automation';
import { legacyInstagramPayload, parseInstagramAutomationEvents, verifyInstagramWebhookSignature } from '../../../../lib/instagram-automation-events';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const verifyToken = process.env.INSTAGRAM_WEBHOOK_VERIFY_TOKEN;
  if (verifyToken && params.get('hub.mode') === 'subscribe' && params.get('hub.verify_token') === verifyToken && params.has('hub.challenge')) {
    return new Response(params.get('hub.challenge'));
  }
  return new Response('Forbidden', { status: 403 });
}

export async function POST(request: Request) {
  const secret = process.env.INSTAGRAM_WEBHOOK_APP_SECRET || process.env.INSTAGRAM_OAUTH_CLIENT_SECRET;
  if (!secret) return new Response('Webhook not configured', { status: 503 });
  const raw = Buffer.from(await request.arrayBuffer());
  if (raw.length > 262144) return new Response('Payload too large', { status: 413 });
  if (!verifyInstagramWebhookSignature(raw, request.headers.get('x-hub-signature-256'), secret)) return new Response('Forbidden', { status: 403 });
  let body: unknown;
  try { body = JSON.parse(raw.toString('utf8')); } catch { return new Response('Invalid JSON', { status: 400 }); }

  try {
    const events = parseInstagramAutomationEvents(body);
    for (const event of events) {
      const legacyAccount = process.env.INSTAGRAM_ACCOUNT_ID;
      if (legacyAccount && event.accountId === legacyAccount) {
        const legacy = legacyInstagramPayload(event);
        if (legacy) await enqueueInstagramJob(legacy.type, legacy.data, legacyAccount, event.occurredAt);
      } else {
        await ingestInstagramAutomationEvent(event);
      }
    }
    // Never log content or sender/account identifiers from customer webhooks.
    console.info('[IG Webhook] verified_events', { count: events.length });
    return Response.json({ received: true });
  } catch {
    console.error('[IG Webhook] enqueue_failed');
    return new Response('Webhook processing failed', { status: 503 });
  }
}
