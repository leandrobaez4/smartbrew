import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('./instagram-login', () => ({ instagramGraphRoot: (loginType?: string) => loginType === 'UNIFIED' ? 'https://graph.facebook.com/v27.0' : 'https://graph.instagram.com/v24.0' }));
import { findNextFlowPost } from './flow-next-post';

const base = 'https://graph.instagram.com/v24.0/1234/media';
const activation = new Date('2026-11-12T01:00:00Z');
const until = new Date('2026-11-13T01:00:00Z');
const row = (id: string, timestamp: string) => ({ id, timestamp });
const response = (data: unknown[], next?: string) => Response.json({ data, ...(next ? { paging: { next } } : {}) });
afterEach(() => vi.unstubAllGlobals());

describe('next publication lookup', () => {
  it('uses the oldest media within the activation interval across all pages', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(response([row('101', '2026-11-12T05:00:00Z'), row('102', '2026-11-13T02:00:00Z')], `${base}?after=x&access_token=redacted`)).mockResolvedValueOnce(response([row('103', '2026-11-12T03:00:00Z'), row('104', '2026-11-12T01:00:00Z'), row('105', '2026-11-12T00:30:00Z')]));
    vi.stubGlobal('fetch', fetcher);
    expect(await findNextFlowPost('abc', '1234', activation, until)).toBe('103');
    expect(fetcher.mock.calls[0][0].searchParams.get('since')).toBe(String(activation.getTime() / 1000));
    expect(fetcher.mock.calls[1][0].searchParams.has('access_token')).toBe(false);
    expect(fetcher.mock.calls[1][1].headers.Authorization).toBe('Bearer abc');
  });
  it('rejects incomplete, ambiguous and cross-account responses', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(response([row('101', '2026-11-12T05:00:00Z')], 'https://example.invalid/v24.0/1234/media')).mockResolvedValueOnce(response([row('101', '2026-11-12T05:00:00Z')], 'https://graph.instagram.com/v24.0/5678/media')).mockResolvedValueOnce(response([row('101', '2026-11-12T05:00:00Z'), row('102', '2026-11-12T05:00:00Z')])).mockResolvedValueOnce(response([row('101', 'bad')]));
    vi.stubGlobal('fetch', fetcher);
    for (let i = 0; i < 4; i++) expect(await findNextFlowPost('abc', '1234', activation, until)).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(4);
  });
});

it('rejects pagination that tries to cross the selected Unified host', async () => {
  const fetcher = vi.fn().mockResolvedValue(response([row('101', '2026-11-12T05:00:00Z')], `${base}?after=x`));
  vi.stubGlobal('fetch', fetcher);
  expect(await findNextFlowPost('system-token', '1234', activation, until, 'UNIFIED')).toBeNull();
  expect(String(fetcher.mock.calls[0][0])).toContain('https://graph.facebook.com/v27.0/1234/media?');
  expect(fetcher).toHaveBeenCalledOnce();
});
