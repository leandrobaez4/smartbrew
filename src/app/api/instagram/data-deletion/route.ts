import { getInstagramDataDeletionReceipt, removeInstagramData } from '../../../../lib/instagram-data-removal';
import {
  InstagramSignedRequestError,
  readInstagramSignedRequest,
} from '../../../../lib/instagram-signed-request';
import { logSystemEvent } from '../../../../lib/logger';

export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store' };

function portalOrigin() {
  const origin = new URL(process.env.INSTAGRAM_PORTAL_ORIGIN || 'https://www.smartbrew.tech');
  if (origin.protocol !== 'https:' && !(process.env.NODE_ENV !== 'production' && origin.hostname === 'localhost')) throw new Error('Invalid portal origin');
  return origin.origin;
}

export async function POST(request: Request) {
  try {
    const { subjectId, issuedAt, requestHash } = await readInstagramSignedRequest(request);
    const result = await removeInstagramData(subjectId, 'delete', { issuedAt, requestHash });
    if (!result.confirmationCode) throw new Error('Deletion receipt was not created');
    const statusUrl = new URL('/api/instagram/data-deletion', portalOrigin());
    statusUrl.searchParams.set('code', result.confirmationCode);
    await logSystemEvent('INFO', 'instagram_data_deletion', 'Instagram data deletion request completed.', {
      matchedData: result.matched,
      replayed: result.replayed,
    });
    return Response.json({ url: statusUrl.toString(), confirmation_code: result.confirmationCode }, { headers: noStore });
  } catch (error) {
    if (error instanceof InstagramSignedRequestError) return new Response('Invalid request', { status: error.status });
    await logSystemEvent('ERROR', 'instagram_data_deletion', 'Instagram data deletion callback failed.');
    return new Response('Unable to process deletion request', { status: 503 });
  }
}

export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get('code');
  let receipt: Awaited<ReturnType<typeof getInstagramDataDeletionReceipt>>;
  try { receipt = await getInstagramDataDeletionReceipt(code); } catch { return new Response('Unable to read deletion status.', { status: 503, headers: noStore }); }
  if (!receipt?.completedAt) return new Response('Deletion confirmation not found.', { status: 404, headers: noStore });
  const completedAt = new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'long',
    timeStyle: 'long',
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(receipt.completedAt);
  return new Response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Eliminación de datos de Instagram · SmartBrew</title></head><body><main><h1>Solicitud completada</h1><p>SmartBrew procesó la solicitud de eliminación de los datos asociados a la conexión de Instagram.</p><p>Código de confirmación: <code>${code}</code></p><p>Fecha de procesamiento: <time>${completedAt}</time>.</p><p>La cuenta del portal puede conservar datos proporcionados directamente a SmartBrew que no provienen de Instagram, conforme a la política de privacidad.</p><p><a href="/politica-de-privacidad#eliminacion-de-datos">Ver política de privacidad</a></p></main></body></html>`, {
    headers: { ...noStore, 'Content-Type': 'text/html; charset=utf-8', 'Referrer-Policy': 'no-referrer' },
  });
}
