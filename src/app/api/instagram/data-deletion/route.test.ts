import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ remove: vi.fn(), getReceipt: vi.fn(), log: vi.fn() }));
vi.mock('../../../../lib/instagram-data-removal', () => ({
  removeInstagramData: m.remove,
  getInstagramDataDeletionReceipt: m.getReceipt,
}));
vi.mock('../../../../lib/logger', () => ({ logSystemEvent: m.log }));

import { GET, POST } from './route';

function request(secret = 'instagram-secret') {
  const encoded = Buffer.from(JSON.stringify({ algorithm: 'HMAC-SHA256', user_id: '123', issued_at: 1794564000 })).toString('base64url');
  const signature = createHmac('sha256', secret).update(encoded).digest('base64url');
  return new Request('https://www.smartbrew.tech/api/instagram/data-deletion', {
    method: 'POST',
    body: new URLSearchParams({ signed_request: `${signature}.${encoded}` }),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('INSTAGRAM_OAUTH_CLIENT_SECRET', 'instagram-secret');
  vi.stubEnv('INSTAGRAM_PORTAL_ORIGIN', 'https://www.smartbrew.tech');
  m.remove.mockResolvedValue({ matched: true, confirmationCode: 'c'.repeat(64), replayed: false });
  m.getReceipt.mockImplementation(async code => code === 'c'.repeat(64)
    ? { completedAt: new Date('2026-11-13T10:01:00Z') }
    : null);
});
afterEach(() => vi.unstubAllEnvs());

it('deletes data and returns Meta a human-readable status URL and confirmation code', async () => {
  const response = await POST(request());
  expect(response.status).toBe(200);
  const result = await response.json();
  expect(result.confirmation_code).toMatch(/^[a-f0-9]{64}$/);
  expect(result.url).toBe(`https://www.smartbrew.tech/api/instagram/data-deletion?code=${result.confirmation_code}`);
  expect(m.remove).toHaveBeenCalledWith('123', 'delete', {
    issuedAt: expect.any(Date),
    requestHash: expect.stringMatching(/^[a-f0-9]{64}$/),
  });

  const status = await GET(new Request(result.url));
  expect(status.status).toBe(200);
  const html = await status.text();
  expect(html).toContain('Solicitud completada');
  expect(html).toContain(result.confirmation_code);
});

it('rejects invalid confirmations and invalid signed callbacks', async () => {
  expect((await GET(new Request('https://www.smartbrew.tech/api/instagram/data-deletion?code=bad'))).status).toBe(404);
  expect((await POST(request('wrong-secret'))).status).toBe(400);
  expect(m.remove).not.toHaveBeenCalled();
});

it('returns a retryable error and no receipt when deletion fails', async () => {
  m.remove.mockRejectedValue(new Error('database unavailable'));
  const response = await POST(request());
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain('confirmation_code');
  expect(m.log).toHaveBeenCalledWith('ERROR', 'instagram_data_deletion', expect.any(String));
});
