import { NextRequest, NextResponse } from 'next/server';
import { Receiver } from '@upstash/qstash';
import { processInstagramComment, processInstagramDirectMessage } from '@/lib/instagram-bot';
import { legacyInstagramJob } from '@/lib/queue/instagram-queue';
import { getMetaErrorDetails } from '@/lib/meta-api';
import { logSystemEvent } from '@/lib/logger';

export const dynamic = 'force-dynamic';

/**
 * Endpoint consumidor de la cola de Instagram
 * Invocado por QStash (o por cualquier despachador seguro) después del delay configurado
 */
export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();

    // Mandatory authentication even when deployment is misconfigured.
    const currentSigningKey = process.env.QSTASH_CURRENT_SIGNING_KEY;
    const nextSigningKey = process.env.QSTASH_NEXT_SIGNING_KEY;
    if (!currentSigningKey || !nextSigningKey) return NextResponse.json({ error: 'Queue not configured' }, { status: 503 });
    if (Buffer.byteLength(rawBody, 'utf8') > 262144) return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
    const signature = request.headers.get('upstash-signature');
    if (!signature) return NextResponse.json({ error: 'Forbidden' }, { status: 401 });
    try {
      const isValid = await new Receiver({ currentSigningKey, nextSigningKey }).verify({
        signature,
        body: rawBody,
        url: request.url,
      });
      if (!isValid) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    } catch { return NextResponse.json({ error: 'Forbidden' }, { status: 403 }); }

    let parsed: unknown;
    try { parsed = JSON.parse(rawBody); } catch { return NextResponse.json({ error: 'Invalid payload' }, { status: 400 }); }
    const payload = legacyInstagramJob(parsed);
    if (!payload) return NextResponse.json({ error: 'Invalid or expired legacy payload' }, { status: 400 });

    console.log(`[Queue Consumer] Procesando tarea de cola tipo "${payload.type}" recibida.`);

    if (payload.type === 'comment') {
      await processInstagramComment(payload.data);
    } else {
      await processInstagramDirectMessage(payload.data);
    }

    return NextResponse.json({ 
      success: true, 
      type: payload.type,
      processedAt: new Date().toISOString() 
    }, { status: 200 });
  } catch (error: unknown) {
    const details = getMetaErrorDetails(error);
    const messageId = request.headers.get('upstash-message-id');
    const retried = request.headers.get('upstash-retried');
    console.error('[Queue Consumer] Error procesando tarea de la cola:', {
      messageId,
      retried,
      ...details,
    });
    await logSystemEvent('ERROR', 'queue_qstash_failed', `Falló el procesamiento de un mensaje QStash: ${String(details.message)}`, {
      messageId,
      retried,
      ...details,
    });
    // Retornamos 500 para que QStash reintente automáticamente según su política
    return NextResponse.json({
      error: String(details.message),
      messageId,
      retryable: details.retryable,
    }, { status: 500 });
  }
}
