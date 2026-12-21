import { afterEach, expect, it, vi } from 'vitest';

const { maintain } = vi.hoisted(() => ({ maintain: vi.fn() }));
vi.mock('@/lib/instagram-automation-maintenance', () => ({ maintainInstagramAutomations: maintain }));
import { GET } from './route';

afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });
function request(authorization?: string) {
  return new Request('https://www.smartbrew.tech/api/cron/instagram-automation', { headers: authorization ? { authorization } : {} });
}

it('requires the configured cron secret', async () => {
  vi.stubEnv('CRON_SECRET', '');
  expect((await GET(request())).status).toBe(503);
  vi.stubEnv('CRON_SECRET', 'maintenance-secret');
  expect((await GET(request('Bearer wrong-secret'))).status).toBe(401);
  expect(maintain).not.toHaveBeenCalled();
});

it('returns safe maintenance counts for an authorized scheduler', async () => {
  vi.stubEnv('CRON_SECRET', 'maintenance-secret');
  maintain.mockResolvedValue({ refreshed: 1, removed: 2 });
  const response = await GET(request('Bearer maintenance-secret'));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ refreshed: 1, removed: 2 });
});
