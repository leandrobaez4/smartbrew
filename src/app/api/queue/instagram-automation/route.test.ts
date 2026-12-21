import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ verify: vi.fn(), process: vi.fn() }));
vi.mock('@upstash/qstash', () => ({ Receiver: class { verify = mocks.verify; } }));
vi.mock('../../../../lib/instagram-automation', () => ({ processInstagramAutomationEvent: mocks.process }));
import { POST } from './route';

const eventId = 'cjld2cjxh0000qzrmn831i7rn';
const url = 'https://example.test/api/queue/instagram-automation';
const request = (body: string, signature = 'signature') => new Request(url, { method: 'POST', body, headers: { 'upstash-signature': signature } });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('QSTASH_CURRENT_SIGNING_KEY', 'current');
  vi.stubEnv('QSTASH_NEXT_SIGNING_KEY', 'next');
  mocks.verify.mockResolvedValue(true);
  mocks.process.mockResolvedValue('SENT');
});
afterEach(() => vi.unstubAllEnvs());

it('requires both signing keys and verifies the exact signed queue payload', async () => {
  const raw = JSON.stringify({ eventId });
  vi.stubEnv('QSTASH_NEXT_SIGNING_KEY', '');
  expect((await POST(request(raw))).status).toBe(503);
  vi.stubEnv('QSTASH_NEXT_SIGNING_KEY', 'next');
  mocks.verify.mockResolvedValueOnce(false);
  expect((await POST(request(raw, 'invalid'))).status).toBe(401);
  expect(mocks.verify).toHaveBeenCalledWith({ body: raw, signature: 'invalid', url });
  expect(mocks.process).not.toHaveBeenCalled();
  expect((await POST(request(raw))).status).toBe(200);
  expect(mocks.process).toHaveBeenCalledWith(eventId);
});

it('rejects an invalid event ID and surfaces retryable processing failures safely', async () => {
  expect((await POST(request(JSON.stringify({ eventId: '../../admin' })))).status).toBe(400);
  expect(mocks.process).not.toHaveBeenCalled();
  mocks.process.mockRejectedValueOnce(new Error('secret error'));
  const response = await POST(request(JSON.stringify({ eventId })));
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain('secret');
});
