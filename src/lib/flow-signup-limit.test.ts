import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { hashSecret } from './portal-crypto';

const mocks = vi.hoisted(() => ({ query: vi.fn(), headers: vi.fn() }));
vi.mock('./portal', () => ({ portalDb: { $queryRaw: mocks.query } }));
vi.mock('next/headers', () => ({ headers: mocks.headers }));
import { admitFlowSignup } from './flow-signup-limit';

const secret = 'test-only-session-secret-123456789';
const expected = (ip: string) => createHmac('sha256', secret).update(`flow-signup:${ip}`).digest('hex');
const bucket = () => mocks.query.mock.lastCall?.[1];
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('VERCEL', '1');
  vi.stubEnv('SESSION_SECRET', secret);
  mocks.query.mockResolvedValue([{ attempts: 1 }]);
});
afterEach(() => vi.unstubAllEnvs());

it('uses the Vercel edge header preferentially, storing only a keyed hash', async () => {
  mocks.headers.mockResolvedValue(new Headers({ 'x-vercel-forwarded-for': '203.0.113.8', 'x-forwarded-for': '203.0.113.9' }));
  expect(await admitFlowSignup()).toBe(true);
  expect(bucket()).toBe(expected('203.0.113.8'));
  expect(JSON.stringify(mocks.query.mock.calls)).not.toContain('203.0.113');
  expect(mocks.query.mock.lastCall?.[2]).toBe(10);
});

it('normalizes IPv6 to one bucket and uses the alternate Vercel header', async () => {
  mocks.headers.mockResolvedValue(new Headers({ 'x-forwarded-for': '2001:0db8:0000:0000:0000:0000:0000:0001' }));
  expect(await admitFlowSignup()).toBe(true);
  expect(bucket()).toBe(expected('2001:db8::1'));
});

it('uses the same bucket when data is invalid, ambiguous or untrusted', async () => {
  const shared = hashSecret('flow-signup:shared');
  for (const value of ['', 'ip-not-valid', '203.0.113.1,203.0.113.2', 'fe80::1%lo']) {
    mocks.headers.mockResolvedValue(new Headers({ 'x-vercel-forwarded-for': value }));
    expect(await admitFlowSignup()).toBe(true);
    expect(bucket()).toBe(shared);
  }
  vi.stubEnv('VERCEL', '');
  mocks.headers.mockResolvedValue(new Headers({ 'x-vercel-forwarded-for': '203.0.113.1' }));
  expect(await admitFlowSignup()).toBe(true);
  expect(bucket()).toBe(shared);
});

it('returns false when the atomic update reaches the cap, and propagates database failures', async () => {
  mocks.headers.mockResolvedValue(new Headers());
  mocks.query.mockResolvedValueOnce([]);
  expect(await admitFlowSignup()).toBe(false);
  mocks.query.mockRejectedValueOnce(Error('database unavailable'));
  await expect(admitFlowSignup()).rejects.toThrow('database unavailable');
});
