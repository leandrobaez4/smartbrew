import { readFlowApi } from '@/lib/flow-api';

export const dynamic = 'force-dynamic';

function json(body: unknown, status: number, retryAfter?: number) {
  const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', ...(retryAfter ? { 'Retry-After': String(retryAfter) } : {}), ...(status === 401 ? { 'WWW-Authenticate': 'Bearer' } : {}) };
  return Response.json(body, { status, headers });
}

export async function GET(request: Request, { params }: { params: Promise<{ resource: string }> }) {
  const { resource } = await params;
  try {
    const result = await readFlowApi(resource, request.headers.get('Authorization'), new URL(request.url).searchParams);
    return json(result.body, result.status, result.retryAfter);
  } catch {
    return json({ error: 'service_unavailable' }, 503);
  }
}
