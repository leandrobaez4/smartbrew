import { timingSafeEqual } from 'node:crypto';
import { maintainInstagramAutomations } from '@/lib/instagram-automation-maintenance';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return new Response('Not configured', { status: 503 });
  const provided = Buffer.from(request.headers.get('authorization') || '');
  const expected = Buffer.from(`Bearer ${secret}`);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return new Response('Forbidden', { status: 401 });
  }
  try {
    return Response.json(await maintainInstagramAutomations(), { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return new Response('Maintenance failed', { status: 503 });
  }
}
