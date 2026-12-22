import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { hashSecret } from './portal-crypto';

const testUrl = process.env.INSTAGRAM_MVP_TEST_DATABASE_URL;
vi.mock('./portal', async () => {
  const { PrismaClient } = await import('@prisma/client');
  return { portalDb: new PrismaClient({ datasourceUrl: process.env.INSTAGRAM_MVP_TEST_DATABASE_URL || 'postgresql://unused@127.0.0.1:1/unused_test' }) };
});
const mocks = vi.hoisted(() => ({ headers: vi.fn() }));
vi.mock('next/headers', () => ({ headers: mocks.headers }));
import { portalDb } from './portal';
import { admitFlowSignup } from './flow-signup-limit';

describe.skipIf(!testUrl)('Signup limits on disposable PostgreSQL', () => {
  const ip = `2001:db8:${parseInt(randomUUID().slice(0, 4), 16).toString(16)}:abcd::1`;
  const hash = hashSecret(`flow-signup:${ip}`);
  const safeDb = () => testUrl && ['127.0.0.1', 'localhost'].includes(new URL(testUrl).hostname) && new URL(testUrl).pathname.endsWith('_test');
  beforeAll(() => {
    if (!safeDb()) throw Error('Use a disposable local _test database');
    vi.stubEnv('VERCEL', '1');
    vi.stubEnv('SESSION_SECRET', '');
    mocks.headers.mockResolvedValue(new Headers({ 'x-vercel-forwarded-for': ip }));
  });
  afterAll(async () => {
    if (safeDb()) await portalDb.flowSignupLimit.deleteMany({ where: { key: hash } });
    await portalDb.$disconnect();
    vi.unstubAllEnvs();
  });
  it('admits exactly ten concurrent attempts, then resets the expired window', async () => {
    const results = await Promise.all(Array.from({ length: 20 }, () => admitFlowSignup()));
    expect(results.filter(Boolean)).toHaveLength(10);
    const record = await portalDb.flowSignupLimit.findUniqueOrThrow({ where: { key: hash } });
    expect(record.attempts).toBe(10);
    expect(record.windowEnd.getTime()).toBeGreaterThan(Date.now() + 14 * 60_000);
    await portalDb.flowSignupLimit.update({ where: { key: hash }, data: { windowEnd: new Date(Date.now() - 1_000) } });
    expect(await admitFlowSignup()).toBe(true);
    expect((await portalDb.flowSignupLimit.findUniqueOrThrow({ where: { key: hash } })).attempts).toBe(1);
  }, 20_000);
});
