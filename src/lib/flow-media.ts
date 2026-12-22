import { instagramLoginConfig } from './instagram-login';

export type FlowMediaKind = 'posts' | 'stories';
export type FlowMediaItem = { id: string; caption: string | null; type: string | null; permalink: string | null; timestamp: string | null; thumbnailUrl?: string | null };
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

// Retain signed CDN query parameters for rendering, but never expose Graph API
// credentials or use a video file as an image. The browser loads this directly.
function thumbnail(value: unknown) {
  if (typeof value !== 'string' || value.length > 4096 || /[\s\\]/.test(value)) return null;
  try {
    const url = new URL(value);
    const authority = /^https:\/\/([^/?#]+)(?:[/?#]|$)/i.exec(value)?.[1];
    if (url.protocol !== 'https:' || authority?.toLowerCase() !== url.hostname || url.username || url.password || url.port) return null;
    if (!url.hostname.endsWith('.cdninstagram.com') && !url.hostname.endsWith('.fbcdn.net')) return null;
    if ([...url.searchParams.keys()].some(key => key.toLowerCase() === 'access_token')) return null;
    url.hash = '';
    return url.href;
  } catch { return null; }
}

// The picker requests the account's own media through the appropriate edge.
// Caption and CDN URLs are optional. Preserve usable metadata if a field is
// unsupported by the account or Instagram Login version.
export async function listFlowMedia(token: string, accountId: string, kind: FlowMediaKind): Promise<FlowMediaItem[]> {
  if (!/^\d{1,32}$/.test(accountId) || !token) throw new FlowMediaUnavailable(403);
  const { version } = instagramLoginConfig();
  const url = new URL(`https://graph.instagram.com/${version}/${accountId}/${kind === 'stories' ? 'stories' : 'media'}`);
  url.searchParams.set('limit', '30');
  const basic = 'id,media_type,permalink,timestamp';
  const fields = [`${basic},caption,media_url,thumbnail_url`, `${basic},media_url,thumbnail_url`, `${basic},caption`, basic];
  const signal = AbortSignal.timeout(15000);
  async function load() {
    const response = await fetch(new URL(url), { cache: 'no-store', redirect: 'error', signal, headers: { Authorization: `Bearer ${token}` } });
    return { response, payload: await response.json() };
  }
  url.searchParams.set('fields', fields[0]);
  let result = await load();
  for (const fallback of fields.slice(1)) {
    if (result.response.status !== 400 || result.payload?.error?.code !== 100) break;
    url.searchParams.set('fields', fallback);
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
    const type = ['IMAGE','VIDEO','CAROUSEL_ALBUM'].includes(entry.media_type) ? entry.media_type : null;
    unique.set(entry.id, { id: entry.id, caption: typeof entry.caption === 'string' ? entry.caption.slice(0, 160) : null, type, permalink: permalink(entry.permalink), timestamp: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null, thumbnailUrl: type === 'IMAGE' ? thumbnail(entry.media_url) : type === 'VIDEO' ? thumbnail(entry.thumbnail_url) : null });
  }
  return [...unique.values()];
}
