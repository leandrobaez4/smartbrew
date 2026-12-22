import { Receiver } from '@upstash/qstash';
import { executeFlowRun } from '@/lib/flow-engine';

export const maxDuration = 60;

export async function POST(request: Request) {
  const currentSigningKey = process.env.QSTASH_CURRENT_SIGNING_KEY;
  const nextSigningKey = process.env.QSTASH_NEXT_SIGNING_KEY;
  if (!currentSigningKey || !nextSigningKey) return new Response('Queue not configured', { status: 503 });
  const body = await request.text();
  if (Buffer.byteLength(body) > 2048) return new Response('Invalid payload', { status: 400 });
  try {
    if (!await new Receiver({ currentSigningKey, nextSigningKey }).verify({ signature: request.headers.get('upstash-signature') || '', body, url: request.url })) throw Error('signature');
  } catch { return new Response('Forbidden', { status: 401 }); }
  try {
    const { runId, sequence } = JSON.parse(body);
    if (typeof runId !== 'string' || !/^[a-z0-9]{20,40}$/.test(runId) || !Number.isSafeInteger(sequence) || sequence < 0 || sequence > 20) return new Response('Invalid payload', { status: 400 });
    return Response.json({ result: await executeFlowRun(runId, sequence) });
  } catch { return new Response('Processing failed', { status: 503 }); }
}
