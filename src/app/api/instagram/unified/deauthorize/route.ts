import { removeUnifiedInstagramData } from '@/lib/instagram-data-removal';
import { InstagramSignedRequestError, readInstagramSignedRequest } from '@/lib/instagram-signed-request';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { subjectId, issuedAt, requestHash } = await readInstagramSignedRequest(request, 'UNIFIED');
    await removeUnifiedInstagramData(subjectId, 'deauthorize', { issuedAt, requestHash });
    return Response.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return new Response('Unable to process callback', { status: error instanceof InstagramSignedRequestError ? error.status : 503 });
  }
}
