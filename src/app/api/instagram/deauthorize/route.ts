import { removeInstagramData } from '../../../../lib/instagram-data-removal';
import { InstagramSignedRequestError, readInstagramSignedRequest } from '../../../../lib/instagram-signed-request';
import { logSystemEvent } from '../../../../lib/logger';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { subjectId, issuedAt, requestHash } = await readInstagramSignedRequest(request);
    const result = await removeInstagramData(subjectId, 'deauthorize', { issuedAt, requestHash });
    await logSystemEvent('INFO', 'instagram_deauthorize', 'Instagram authorization was removed and the stored connection was cleared.', {
      matchedConnection: result.matched,
    });
    return Response.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof InstagramSignedRequestError) return new Response('Invalid request', { status: error.status });
    await logSystemEvent('ERROR', 'instagram_deauthorize', 'Instagram deauthorization callback failed.');
    return new Response('Unable to process callback', { status: 503 });
  }
}
