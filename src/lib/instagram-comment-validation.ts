import { instagramGraphRoot, parseInstagramJson } from './instagram-login';
import { normalizeInstagramKeyword, instagramMessagingWindowOpen } from './instagram-automation-events';
import { instagramSubjectHash } from './instagram-signed-request';

const numericId = (value: unknown): value is string => typeof value === 'string' && /^\d{1,32}$/.test(value);
const record = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;

// Meta documents user and owner as IDs and also returns them as objects.
const graphId = (value: unknown) => numericId(value) ? value : record(value)?.id;

function ineligible(reason: string) {
  // Only fixed classifications, never comment content, IDs or access tokens.
  console.warn('[Instagram comment validation] ineligible', { reason });
  return null;
}

// Meta's comment webhook timestamp is notification time, not creation time, and
// Instagram Login can also report mentions. Query the actual comment timestamp
// and ownership of the media rather than sending private/public replies to a mention.
export async function validateInstagramComment(event: {
  mediaId: string | null; text: string | null; externalId: string; senderId: string | null; authorizationAt: Date;
  connection: { instagramId: string; loginType?: string; metaSubjectIdHash?: string; username?: string };
}, token: string) {
  if (!event.text || !numericId(event.externalId) || !numericId(event.mediaId) || !numericId(event.senderId)) return ineligible('invalid_event');
  const instagramLogin = event.connection.loginType !== 'UNIFIED';
  const isConnectedAccount = (id: unknown) => numericId(id) && (id === event.connection.instagramId ||
    (instagramLogin && Boolean(event.connection.metaSubjectIdHash) && instagramSubjectHash(id) === event.connection.metaSubjectIdHash));
  const get = async (resource: 'comment' | 'media', id: string, fields: string) => {
    const response = await fetch(`${instagramGraphRoot(event.connection.loginType)}/${id}?${new URLSearchParams({ fields })}`, {
      headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000),
    });
    const body = record(parseInstagramJson(await response.text()));
    const providerError = record(body?.error);
    if (!response.ok || providerError || body?.error_type || !body) {
      const code = providerError?.code ?? body?.code;
      const providerCode = typeof code === 'number' && Number.isSafeInteger(code) && code >= 0 && code < 100_000_000 ? code : undefined;
      console.warn('[Instagram comment validation] graph_error', { resource, httpStatus: response.status, providerCode });
      return { body: undefined, fieldPermissionError: response.status >= 400 && response.status < 500 && (providerCode === 10 || providerCode === 200) };
    }
    return { body, fieldPermissionError: false };
  };
  try {
    if (isConnectedAccount(event.senderId)) return ineligible('self_comment');
    const result = await get('comment', event.externalId, 'id,text,timestamp,media,from,hidden,user');
    // Instagram Login may deny the optional commenter profile. The signed
    // webhook already identifies the commenter, and Meta's private reply API
    // addresses the recipient by comment ID, never by the webhook sender ID.
    const comment = instagramLogin && result.fieldPermissionError
      ? (await get('comment', event.externalId, 'id,text,timestamp,media,hidden,user')).body
      : result.body;
    if (!comment) return ineligible('comment_unavailable');
    if (comment.id !== event.externalId || record(comment.media)?.id !== event.mediaId) return ineligible('comment_or_media_id_mismatch');
    const author = record(comment.from);
    if (comment.from == null ? !instagramLogin : author?.id !== event.senderId) return ineligible('comment_sender_mismatch');
    if (typeof author?.username === 'string' && event.connection.username && author.username.toLowerCase() === event.connection.username.toLowerCase()) return ineligible('self_comment');
    if (comment.hidden === true || (comment.from == null && comment.hidden !== false)) return ineligible('hidden_comment');
    // A `user` field identifies an Instagram app user. When both the account
    // and the commenter are app users, compare actual IDs, including the
    // app-scoped ID hashed at OAuth time, to exclude our own comments.
    if (comment.user != null) {
      const user = graphId(comment.user);
      if (!instagramLogin || !author || !event.connection.metaSubjectIdHash || !numericId(user) || isConnectedAccount(user)) return ineligible('self_comment');
    }
    if (typeof comment.text !== 'string' || normalizeInstagramKeyword(comment.text) !== normalizeInstagramKeyword(event.text)) return ineligible('comment_text_mismatch');
    if (typeof comment.timestamp !== 'string') return ineligible('comment_timestamp_missing');
    const createdAt = new Date(comment.timestamp);
    if (!instagramMessagingWindowOpen('COMMENT', createdAt) || createdAt < event.authorizationAt) return ineligible('comment_outside_window');
    const { body: media } = await get('media', event.mediaId, 'id,owner');
    if (!media || media.id !== event.mediaId || !isConnectedAccount(graphId(media.owner))) return ineligible('media_owner_mismatch');
    if (comment.from == null) console.info('[Instagram comment validation] accepted signed webhook commenter');
    return createdAt;
  } catch { return ineligible('graph_request_failed'); }
}
