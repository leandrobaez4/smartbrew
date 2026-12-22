import { expect, it, vi } from 'vitest';
const m = vi.hoisted(() => ({ resolve: vi.fn() }));
vi.mock('@/lib/flow-link-tracking', () => ({ resolveTrackedLink: m.resolve }));
import { GET, HEAD } from './route';
it('redirects solely to a resolved stored destination and disables caching/referrer', async () => {
  m.resolve.mockResolvedValue('https://shop.example.test/item');
  const response = await GET(new Request('https://flow.smartbrew.tech/r/abc?url=https://evil.test'), { params: Promise.resolve({ id: 'abc' }) });
  expect(response.status).toBe(302);
  expect(response.headers.get('Location')).toBe('https://shop.example.test/item');
  expect(response.headers.get('Cache-Control')).toContain('no-store');
  expect(response.headers.get('Referrer-Policy')).toBe('no-referrer');
  expect(m.resolve).toHaveBeenCalledWith('abc');
});
it('returns no redirect for unknown links or HEAD requests', async () => {
  m.resolve.mockResolvedValue(null);
  const response = await GET(new Request('https://flow.smartbrew.tech/r/absent'), { params: Promise.resolve({ id: 'absent' }) });
  expect(response.status).toBe(404);
  expect(response.headers.get('Location')).toBeNull();
  expect((await HEAD()).status).toBe(405);
});
