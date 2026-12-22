import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('./instagram-login', () => ({ instagramGraphRoot: (loginType?: string) => loginType === 'UNIFIED' ? 'https://graph.facebook.com/v27.0' : 'https://graph.instagram.com/v21.0' }));
import { listFlowMedia } from './flow-media';
const fetchMock = vi.fn();
beforeEach(() => { vi.resetAllMocks(); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => vi.unstubAllGlobals());
it('reads only bounded account-owned media, does not expose tokens or arbitrary fields', async () => {
  fetchMock.mockResolvedValue(Response.json({ data: [{ id: '1', caption: 'Demo', media_type: 'IMAGE', timestamp: '2026-11-12T08:00:00+0000', permalink: 'https://www.instagram.com/p/demo/?access_token=bad', media_url: 'https://example.test/secret' }, { id: 'bad' }, { id: '2', permalink: 'https://attacker.example/' }], paging: { next: 'https://example.test/follow' } }));
  const result = await listFlowMedia('synthetic-token', '456', 'posts');
  expect(fetchMock).toHaveBeenCalledOnce();
  expect(String(fetchMock.mock.calls[0][0])).toBe('https://graph.instagram.com/v21.0/456/media?limit=30&fields=id%2Cmedia_type%2Cpermalink%2Ctimestamp%2Ccaption%2Cmedia_url%2Cthumbnail_url');
  expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer synthetic-token');
  expect(result).toEqual([{ id: '1', caption: 'Demo', type: 'IMAGE', timestamp: '2026-11-12T08:00:00.000Z', permalink: 'https://www.instagram.com/p/demo/', thumbnailUrl: null }, { id: '2', caption: null, type: null, timestamp: null, permalink: null, thumbnailUrl: null }]);
});
it('preserves thumbnail support on Instagram Login if caption is unsupported', async () => {
  const media = 'https://scontent.cdninstagram.com/photo.jpg?signature=fixture';
  fetchMock.mockResolvedValueOnce(Response.json({ error: { code: 100 } }, { status: 400 })).mockResolvedValueOnce(Response.json({ data: [{ id: '1', media_type: 'IMAGE', media_url: media }] }));
  await expect(listFlowMedia('synthetic-token', '456', 'stories')).resolves.toMatchObject([{ id: '1', caption: null, thumbnailUrl: media }]);
  expect(String(fetchMock.mock.calls[1][0])).toContain('/456/stories?limit=30&fields=id%2Cmedia_type%2Cpermalink%2Ctimestamp%2Cmedia_url%2Cthumbnail_url');
});
it('preserves caption or basic metadata if thumbnail fields are unsupported', async () => {
  const unsupported = () => Response.json({ error: { code: 100 } }, { status: 400 });
  fetchMock.mockResolvedValueOnce(unsupported()).mockResolvedValueOnce(unsupported()).mockResolvedValueOnce(Response.json({ data: [{ id: '1', caption: 'Demo' }] }));
  await expect(listFlowMedia('synthetic-token', '456', 'stories')).resolves.toMatchObject([{ id: '1', caption: 'Demo', thumbnailUrl: null }]);
  expect(String(fetchMock.mock.calls[2][0])).toContain('fields=id%2Cmedia_type%2Cpermalink%2Ctimestamp%2Ccaption');
  fetchMock.mockClear();
  fetchMock.mockResolvedValueOnce(unsupported()).mockResolvedValueOnce(unsupported()).mockResolvedValueOnce(unsupported()).mockResolvedValueOnce(Response.json({ data: [{ id: '2' }] }));
  await expect(listFlowMedia('synthetic-token', '456', 'posts')).resolves.toMatchObject([{ id: '2', caption: null, thumbnailUrl: null }]);
  expect(String(fetchMock.mock.calls[3][0])).toContain('fields=id%2Cmedia_type%2Cpermalink%2Ctimestamp');
  expect(fetchMock).toHaveBeenCalledTimes(4);
  expect(fetchMock.mock.calls.every(call => call[1].signal === fetchMock.mock.calls[0][1].signal)).toBe(true);
});
it('returns only validated image or video thumbnail URLs on known Meta CDN hosts', async () => {
  const photo = 'https://scontent.cdninstagram.com/image.jpg?sig=abc&oe=123';
  const poster = 'https://scontent.xx.fbcdn.net/video-cover.jpg?sig=xyz';
  const unsafe = [
    'http://scontent.cdninstagram.com/x.jpg', 'https://cdninstagram.com/x.jpg',
    'https://scontent.cdninstagram.com.attacker.example/x.jpg', 'https://attacker.example/x.jpg',
    'https://username:password@scontent.cdninstagram.com/x.jpg', 'https://scontent.cdninstagram.com:443/x.jpg',
    'https://scontent.cdninstagram.com:444/x.jpg', 'https://scontent.cdninstagram.com/x.jpg?ACCESS_TOKEN=bad',
    'https://scontent.cdninstagram.com./x.jpg', 'https://127.0.0.1/x.jpg',
  ];
  fetchMock.mockResolvedValue(Response.json({ data: [
    { id: '1', media_type: 'IMAGE', media_url: photo },
    { id: '2', media_type: 'VIDEO', media_url: 'https://scontent.cdninstagram.com/video.mp4', thumbnail_url: poster },
    { id: '3', media_type: 'VIDEO', media_url: 'https://scontent.cdninstagram.com/video.mp4' },
    { id: '4', media_type: 'CAROUSEL_ALBUM', media_url: photo },
    { id: '5', media_type: 'IMAGE', thumbnail_url: poster },
    ...unsafe.map((url, index) => ({ id: `${10 + index}`, media_type: 'IMAGE', media_url: url })),
  ] }));
  const result = await listFlowMedia('synthetic-token', '456', 'posts');
  expect(result.map(item => item.thumbnailUrl)).toEqual([photo, poster, null, null, null, ...unsafe.map(() => null)]);
  expect(JSON.stringify(result)).not.toContain('video.mp4');
  expect(fetchMock).toHaveBeenCalledOnce();
});
it('reports expired/unauthorized credentials without passing through provider text', async () => {
  fetchMock.mockResolvedValue(Response.json({ error: { code: 190, message: 'secret-token' } }, { status: 400 }));
  await expect(listFlowMedia('token', '456', 'posts')).rejects.toMatchObject({ status: 403, message: 'Instagram media unavailable' });
});

it('loads Unified media only from the selected Facebook Graph account with its own token', async () => {
  fetchMock.mockResolvedValue(Response.json({ data: [{ id: '321', caption: 'Demo' }] }));
  await expect(listFlowMedia('system-token', '456', 'stories', 'UNIFIED')).resolves.toMatchObject([{ id: '321' }]);
  expect(String(fetchMock.mock.calls[0][0])).toContain('https://graph.facebook.com/v27.0/456/stories?');
  expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer system-token');
});
