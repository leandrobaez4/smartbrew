import { instagramLoginConfig } from './instagram-login';
import { normalizeInstagramKeyword, instagramMessagingWindowOpen } from './instagram-automation-events';

// Meta's comment webhook timestamp is notification time, not creation time, and
// Instagram Login can also report mentions. Query the actual comment timestamp
// and ownership of the media rather than sending private/public replies to a mention.
export async function validateInstagramComment(event: {
  mediaId: string | null; text: string | null; externalId: string; senderId: string | null; authorizationAt: Date;
  connection: { instagramId: string };
}, token: string) {
  if (!event.mediaId || !event.text || !/^\d{1,32}$/.test(event.externalId) || !/^\d{1,32}$/.test(event.mediaId)) return null;
  const { version } = instagramLoginConfig();
  const get = async (id: string, fields: string) => {
    const response = await fetch(`https://graph.instagram.com/${version}/${id}?${new URLSearchParams({ fields })}`, {
      headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) return null;
    return response.json();
  };
  try {
    const comment = await get(event.externalId, 'id,text,timestamp,media,from,hidden,user');
    // Meta returns `user` only for comments created by the app's own user;
    // its ID representation can differ from the professional account ID.
    if (!comment || comment.id !== event.externalId || comment.media?.id !== event.mediaId || comment.from?.id !== event.senderId ||
      comment.hidden === true || comment.user != null || typeof comment.text !== 'string' || normalizeInstagramKeyword(comment.text) !== normalizeInstagramKeyword(event.text) || typeof comment.timestamp !== 'string') return null;
    const createdAt = new Date(comment.timestamp);
    if (!instagramMessagingWindowOpen('COMMENT', createdAt) || createdAt < event.authorizationAt) return null;
    const media = await get(event.mediaId, 'id,owner');
    if (!media || media.id !== event.mediaId || media.owner?.id !== event.connection.instagramId) return null;
    return createdAt;
  } catch { return null; }
}
