import { instagramLoginConfig } from './instagram-login';

export type FlowMediaKind = 'posts' | 'stories';
export type FlowMediaItem = { id: string; caption: string | null; type: string | null; permalink: string | null; timestamp: string | null };
export class FlowMediaUnavailable extends Error {
  constructor(readonly status: 403 | 429 | 503) { super('Instagram media unavailable'); }
}

function permalink(value: unknown) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || !['www.instagram.com', 'instagram.com'].includes(url.hostname) || url.username || url.password || url.port) return null;
    return `${url.origin}${url.pathname}`;
  } catch { return null; }
}

// The picker requests the account's own media through the appropriate edge.
// Caption is not guaranteed with Instagram Login. Fall back to basic metadata.
export async function listFlowMedia(token: string, accountId: string, kind: FlowMediaKind): Promise<FlowMediaItem[]> {
  if (!/^\d{1,32}$/.test(accountId) || !token) throw new FlowMediaUnavailable(403);
  const { version } = instagramLoginConfig();
  const url = new URL(`https://graph.instagram.com/${version}/${accountId}/${kind === 'stories' ? 'stories' : 'media'}`);
  url.searchParams.set('limit', '30');
  url.searchParams.set('fields', 'id,caption,media_type,permalink,timestamp');
  async function load() {
    const response = await fetch(url, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000), headers: { Authorization: `Bearer ${token}` } });
    return { response, payload: await response.json() };
  }
  let result = await load();
  if (result.response.status === 400 && result.payload?.error?.code === 100) {
    url.searchParams.set('fields', 'id,media_type,permalink,timestamp');
    result = await load();
  }
  const { response, payload } = result;
  if (!response.ok || payload?.error) {
    const code = payload?.error?.code;
    throw new FlowMediaUnavailable(response.status === 429 || [4, 17, 32, 80002].includes(code) ? 429 : response.status === 401 || response.status === 403 || [10, 190, 200].includes(code) ? 403 : 503);
  }
  if (!Array.isArray(payload?.data)) throw new FlowMediaUnavailable(503);
  const unique = new Map<string, FlowMediaItem>();
  for (const entry of payload.data.slice(0, 30)) {
    if (!entry || typeof entry.id !== 'string' || !/^\d{1,32}$/.test(entry.id)) continue;
    const timestamp = typeof entry.timestamp === 'string' ? Date.parse(entry.timestamp) : NaN;
    unique.set(entry.id, { id: entry.id, caption: typeof entry.caption === 'string' ? entry.caption.slice(0, 160) : null, type: ['IMAGE','VIDEO','CAROUSEL_ALBUM'].includes(entry.media_type) ? entry.media_type : null, permalink: permalink(entry.permalink), timestamp: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null });
  }
  return [...unique.values()];
}
