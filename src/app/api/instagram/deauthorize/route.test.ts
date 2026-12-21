import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ remove: vi.fn(), log: vi.fn() }));
vi.mock('../../../../lib/instagram-data-removal', () => ({ removeInstagramData: m.remove }));
vi.mock('../../../../lib/logger', () => ({ logSystemEvent: m.log }));

import { POST } from './route';

function request(secret = 'instagram-secret') {
  const encoded = Buffer.from(JSON.stringify({ algorithm: 'HMAC-SHA256', user_id: '123', issued_at: 1794564000 })).toString('base64url');
  const signature = createHmac('sha256', secret).update(encoded).digest('base64url');
  return new Request('https://www.smartbrew.tech/api/instagram/deauthorize', {
    method: 'POST',
    body: new URLSearchParams({ signed_request: `${signature}.${encoded}` }),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('INSTAGRAM_OAUTH_CLIENT_SECRET', 'instagram-secret');
  m.remove.mockResolvedValue({ matched: true });
});
afterEach(() => vi.unstubAllEnvs());

it('acknowledges a valid, signed, idempotent deauthorization callback', async () => {
  const response = await POST(request());
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ success: true });
  expect(m.remove).toHaveBeenCalledWith('123', 'deauthorize', {
    issuedAt: expect.any(Date),
    requestHash: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
});

it('rejects an invalid signature before touching stored data', async () => {
  const response = await POST(request('wrong-secret'));
  expect(response.status).toBe(400);
  expect(m.remove).not.toHaveBeenCalled();
});

it('returns a retryable error without claiming success when storage fails', async () => {
  m.remove.mockRejectedValue(new Error('database unavailable'));
  const response = await POST(request());
  expect(response.status).toBe(503);
  expect(m.log).toHaveBeenCalledWith('ERROR', 'instagram_deauthorize', expect.any(String));
});
