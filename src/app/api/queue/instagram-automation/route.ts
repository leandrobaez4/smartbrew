import { Receiver } from '@upstash/qstash';
import { processInstagramAutomationEvent } from '../../../../lib/instagram-automation';
import { validInstagramAutomationEventId } from '../../../../lib/queue/instagram-automation';

export const maxDuration = 60;

export async function POST(request: Request) {
  const currentSigningKey = process.env.QSTASH_CURRENT_SIGNING_KEY;
  const nextSigningKey = process.env.QSTASH_NEXT_SIGNING_KEY;
  if (!currentSigningKey || !nextSigningKey) return new Response('Queue not configured', { status: 503 });
  const body = await request.text();
  if (Buffer.byteLength(body, 'utf8') > 2048) return new Response('Invalid payload', { status: 400 });
  try {
    if (!await new Receiver({ currentSigningKey, nextSigningKey }).verify({ signature: request.headers.get('upstash-signature') || '', body, url: request.url })) throw new Error('signature');
  } catch { return new Response('Forbidden', { status: 401 }); }

  let eventId: string;
  try {
    eventId = JSON.parse(body).eventId;
    if (!validInstagramAutomationEventId(eventId)) throw new Error('event');
  } catch { return new Response('Invalid payload', { status: 400 }); }
  try { return Response.json({ result: await processInstagramAutomationEvent(eventId) }); }
  catch { return new Response('Processing failed', { status: 503 }); }
}
