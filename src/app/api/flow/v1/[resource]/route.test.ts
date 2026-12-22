import { beforeEach, expect, it, vi } from 'vitest';
const m = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('@/lib/flow-api', () => ({ readFlowApi: m.read }));
import { GET } from './route';

const params = Promise.resolve({ resource: 'contacts' });
beforeEach(() => vi.resetAllMocks());
it('authenticates with the Authorization header and never sends cacheable contact data', async () => {
  m.read.mockResolvedValue({ status: 200, body: { items: [], nextCursor: null } });
  const request = new Request('https://flow.smartbrew.tech/api/flow/v1/contacts?limit=5&ownerId=other', { headers: { Authorization: 'Bearer synthetic' } });
  const response = await GET(request, { params });
  expect(m.read).toHaveBeenCalledWith('contacts', 'Bearer synthetic', new URL(request.url).searchParams);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(await response.json()).toEqual({ items: [], nextCursor: null });
});
it('returns rate limit guidance and a generic failure without leaking provider errors', async () => {
  const request = new Request('https://flow.smartbrew.tech/api/flow/v1/contacts?apiKey=ignored');
  m.read.mockResolvedValueOnce({ status: 429, body: { error: 'rate_limit' }, retryAfter: 42 });
  expect((await GET(request, { params })).headers.get('retry-after')).toBe('42');
  m.read.mockRejectedValueOnce(Error('provider secret'));
  const response = await GET(request, { params });
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: 'service_unavailable' });
  expect(m.read.mock.calls.every(call => call[1] === null)).toBe(true);
});
