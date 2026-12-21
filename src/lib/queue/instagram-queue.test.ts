import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { legacyInstagramJob } from './instagram-queue';

beforeEach(() => vi.stubEnv('INSTAGRAM_ACCOUNT_ID', '100'));
afterEach(() => vi.unstubAllEnvs());

it('requires an account envelope and the matching recipient for the legacy bot', () => {
  const payload = { accountId: '100', type: 'dm', createdAt: new Date().toISOString(), data: {
    sender: { id: '300' }, recipient: { id: '100' }, timestamp: Date.now(), message: { mid: 'message', text: 'info' },
  } };
  expect(legacyInstagramJob(payload)).toMatchObject({ type: 'dm', data: { recipient: { id: '100' } } });
  expect(legacyInstagramJob({ ...payload, accountId: '200' })).toBeNull();
  expect(legacyInstagramJob({ ...payload, accountId: undefined })).toBeNull();
  expect(legacyInstagramJob({ ...payload, data: { ...payload.data, recipient: { id: '200' } } })).toBeNull();
});
