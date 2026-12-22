import { removeUnifiedInstagramData } from '@/lib/instagram-data-removal';
import { InstagramSignedRequestError, readInstagramSignedRequest } from '@/lib/instagram-signed-request';
import { instagramPortalOrigin } from '@/lib/instagram-portal-origin';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { subjectId, issuedAt, requestHash } = await readInstagramSignedRequest(request, 'UNIFIED');
    const result = await removeUnifiedInstagramData(subjectId, 'delete', { issuedAt, requestHash });
    if (!result.confirmationCode) throw Error('Missing receipt');
    const statusUrl = new URL('/api/instagram/data-deletion', instagramPortalOrigin());
    statusUrl.searchParams.set('code', result.confirmationCode);
    return Response.json({ url: statusUrl.href, confirmation_code: result.confirmationCode }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return new Response('Unable to process deletion request', { status: error instanceof InstagramSignedRequestError ? error.status : 503 });
  }
}
