import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ legacy: vi.fn(), ingest: vi.fn() }));
vi.mock('../../../../lib/queue/instagram-queue', () => ({ enqueueInstagramJob: mocks.legacy }));
vi.mock('../../../../lib/instagram-automation', () => ({ ingestInstagramAutomationEvent: mocks.ingest }));
import { GET, POST } from './route';

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('INSTAGRAM_WEBHOOK_APP_SECRET', 'secret');
  vi.stubEnv('INSTAGRAM_WEBHOOK_VERIFY_TOKEN', 'verify');
  vi.stubEnv('INSTAGRAM_ACCOUNT_ID', '100');
});
afterEach(() => vi.unstubAllEnvs());

function request(body: string, sign = true) {
  return new Request('https://example.test/api/webhooks/instagram', {
    method: 'POST', body,
    headers: sign ? { 'x-hub-signature-256': `sha256=${createHmac('sha256', 'secret').update(body).digest('hex')}` } : {},
  });
}

it('fails closed on missing handshake configuration and unsigned webhook writes', async () => {
  expect((await GET(new Request('https://example.test/?hub.mode=subscribe&hub.verify_token=verify&hub.challenge=test'))).status).toBe(200);
  vi.stubEnv('INSTAGRAM_WEBHOOK_VERIFY_TOKEN', '');
  expect((await GET(new Request('https://example.test/?hub.mode=subscribe&hub.verify_token=smartbrew_secret_webhook_2026&hub.challenge=test'))).status).toBe(403);
  expect((await POST(request('{}', false))).status).toBe(403);
  expect(mocks.ingest).not.toHaveBeenCalled();
  expect(mocks.legacy).not.toHaveBeenCalled();
});

it('routes only the configured account to the original bot and every other account to the isolated service', async () => {
  const dm = (recipient: string) => ({ sender: { id: '300' }, recipient: { id: recipient }, timestamp: Date.now(), message: { mid: 'message1', text: 'info' } });
  const payload = JSON.stringify({ object: 'instagram', entry: [{ id: '100', messaging: [dm('100'), dm('200')] }, { id: '200', messaging: [dm('200')] }] });
  expect((await POST(request(payload))).status).toBe(200);
  expect(mocks.legacy).toHaveBeenCalledTimes(1);
  expect(mocks.legacy).toHaveBeenCalledWith('dm', expect.objectContaining({ recipient: { id: '100' } }), '100', expect.any(Date));
  expect(mocks.ingest).toHaveBeenCalledTimes(1);
  expect(mocks.ingest).toHaveBeenCalledWith(expect.objectContaining({ accountId: '200' }));
});

it('routes signed live comments to tenant intake without dispatching reserved SmartBrew live events', async () => {
  const live = { field: 'live_comments', value: { comment_id: '301', from: { id: '400' }, media: { id: '500' }, text: 'info' } };
  const payload = JSON.stringify({ object: 'instagram', entry: [{ id: '100', time: Date.now(), changes: [live] }, { id: '200', time: Date.now(), changes: [live] }] });
  expect((await POST(request(payload))).status).toBe(200);
  expect(mocks.legacy).not.toHaveBeenCalled();
  expect(mocks.ingest).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: 'LIVE_COMMENT', accountId: '200', externalId: '301' }));
});
