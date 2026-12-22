import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('./instagram-login', () => ({ instagramLoginConfig: () => ({ version: 'v21.0' }) }));
import { listFlowMedia } from './flow-media';
const fetchMock = vi.fn();
beforeEach(() => { vi.resetAllMocks(); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => vi.unstubAllGlobals());
it('reads only bounded account-owned media, does not expose tokens or arbitrary fields', async () => {
  fetchMock.mockResolvedValue(Response.json({ data: [{ id: '1', caption: 'Demo', media_type: 'IMAGE', timestamp: '2026-11-12T08:00:00+0000', permalink: 'https://www.instagram.com/p/demo/?access_token=bad', media_url: 'https://example.test/secret' }, { id: 'bad' }, { id: '2', permalink: 'https://attacker.example/' }], paging: { next: 'https://example.test/follow' } }));
  const result = await listFlowMedia('synthetic-token', '456', 'posts');
  expect(fetchMock).toHaveBeenCalledOnce();
  expect(String(fetchMock.mock.calls[0][0])).toBe('https://graph.instagram.com/v21.0/456/media?limit=30&fields=id%2Ccaption%2Cmedia_type%2Cpermalink%2Ctimestamp');
  expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer synthetic-token');
  expect(result).toEqual([{ id: '1', caption: 'Demo', type: 'IMAGE', timestamp: '2026-11-12T08:00:00.000Z', permalink: 'https://www.instagram.com/p/demo/' }, { id: '2', caption: null, type: null, timestamp: null, permalink: null }]);
});
it('falls back to metadata when caption is unsupported in Instagram Login', async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ error: { code: 100 } }, { status: 400 })).mockResolvedValueOnce(Response.json({ data: [{ id: '1' }] }));
  await expect(listFlowMedia('synthetic-token', '456', 'stories')).resolves.toHaveLength(1);
  expect(String(fetchMock.mock.calls[1][0])).toContain('/456/stories?limit=30&fields=id%2Cmedia_type%2Cpermalink%2Ctimestamp');
});
it('reports expired/unauthorized credentials without passing through provider text', async () => {
  fetchMock.mockResolvedValue(Response.json({ error: { code: 190, message: 'secret-token' } }, { status: 400 }));
  await expect(listFlowMedia('token', '456', 'posts')).rejects.toMatchObject({ status: 403, message: 'Instagram media unavailable' });
});
