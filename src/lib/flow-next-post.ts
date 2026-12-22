import { instagramLoginConfig } from './instagram-login';

type Candidate = { id: string; timestamp: number };

/** Resolve the first visible post after publication, using a complete bounded
 *  time-range read. Partial or ambiguous results cannot activate a trigger. */
export async function findNextFlowPost(token: string, accountId: string, activatedAt: Date, until: Date): Promise<string | null> {
  if (!/^\d{1,32}$/.test(accountId) || !token || activatedAt >= until) return null;
  try {
    const { version } = instagramLoginConfig();
    const base = new URL(`https://graph.instagram.com/${version}/${accountId}/media`);
    base.searchParams.set('fields', 'id,timestamp');
    base.searchParams.set('limit', '100');
    base.searchParams.set('since', String(Math.floor(activatedAt.getTime() / 1000)));
    base.searchParams.set('until', String(Math.ceil(until.getTime() / 1000)));
    let url = base;
    const seen = new Set<string>();
    const candidates = new Map<string, Candidate>();
    const deadline = Date.now() + 12_000;
    for (let page = 0; page < 10; page++) {
      if (seen.has(url.href) || Date.now() >= deadline) return null;
      seen.add(url.href);
      const response = await fetch(url, { cache: 'no-store', redirect: 'error', headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())) });
      if (!response.ok) return null;
      const payload = await response.json();
      if (!Array.isArray(payload?.data) || payload.error) return null;
      for (const row of payload.data) {
        if (!row || typeof row.id !== 'string' || !/^\d{1,32}$/.test(row.id) || typeof row.timestamp !== 'string') return null;
        const timestamp = Date.parse(row.timestamp);
        if (!Number.isFinite(timestamp)) return null;
        if (timestamp > activatedAt.getTime() && timestamp <= until.getTime()) candidates.set(row.id, { id: row.id, timestamp });
      }
      const next = payload.paging?.next;
      if (!next) {
        const ordered = [...candidates.values()].sort((a, b) => a.timestamp - b.timestamp);
        return ordered.length > 0 && ordered[0].timestamp !== ordered[1]?.timestamp ? ordered[0].id : null;
      }
      // Meta supplies the next page. Restrict both the path and the host to this
      // exact authorized account and remove token-bearing query parameters.
      if (typeof next !== 'string') return null;
      url = new URL(next);
      if (url.origin !== base.origin || url.pathname !== base.pathname || url.username || url.password || url.hash) return null;
      url.searchParams.delete('access_token');
      url.searchParams.delete('appsecret_proof');
    }
  } catch { return null; }
  return null;
}
