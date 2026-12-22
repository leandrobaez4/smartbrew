import { resolveTrackedLink } from '@/lib/flow-link-tracking';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store, private', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff' };

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const destination = await resolveTrackedLink((await params).id);
    if (destination) return new Response(null, { status: 302, headers: { ...headers, Location: destination } });
    return new Response('Enlace no disponible.', { status: 404, headers });
  } catch {
    return new Response('Enlace no disponible.', { status: 503, headers });
  }
}

export async function HEAD() {
  return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET' } });
}
