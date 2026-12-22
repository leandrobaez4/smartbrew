import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const { ingest } = vi.hoisted(() => ({ ingest: vi.fn() }));
vi.mock('../../../../../lib/instagram-automation', () => ({ ingestInstagramAutomationEvent: ingest }));
import { GET, POST } from './route';

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('INSTAGRAM_UNIFIED_APP_SECRET', 'unified-secret');
  vi.stubEnv('INSTAGRAM_UNIFIED_WEBHOOK_VERIFY_TOKEN', 'unified-verify');
  vi.stubEnv('INSTAGRAM_OAUTH_CLIENT_SECRET', 'legacy-secret');
  vi.stubEnv('INSTAGRAM_ACCOUNT_ID', '100');
});
afterEach(() => vi.unstubAllEnvs());

it('requires the unified verifier and routes only signed unified notifications to the matching provider', async () => {
  expect(await (await GET(new Request('https://example.test/?hub.mode=subscribe&hub.verify_token=unified-verify&hub.challenge=123'))).text()).toBe('123');
  expect((await GET(new Request('https://example.test/?hub.mode=subscribe&hub.verify_token=legacy-verify&hub.challenge=123'))).status).toBe(403);
  const entry = (id: string) => ({ id, time: Date.now(), changes: [{ field: 'live_comments', value: { comment_id: '301', from: { id: '400' }, media: { id: '500' }, text: 'info' } }] });
  const body = JSON.stringify({ object: 'instagram', entry: [entry('100'), entry('200')] });
  const signed = (secret: string) => new Request('https://example.test/', { method: 'POST', body, headers: { 'x-hub-signature-256': `sha256=${createHmac('sha256', secret).update(body).digest('hex')}` } });
  expect((await POST(signed('legacy-secret'))).status).toBe(403);
  expect(ingest).not.toHaveBeenCalled();
  expect((await POST(signed('unified-secret'))).status).toBe(200);
  expect(ingest).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: 'LIVE_COMMENT', accountId: '200' }), 'UNIFIED');
});
