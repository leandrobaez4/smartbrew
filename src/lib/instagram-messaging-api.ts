import { validInstagramButtonMessage, type InstagramUrlButton } from './instagram-message-buttons';
import { instagramGraphRoot } from './instagram-login';

export class InstagramMessagingError extends Error {
  constructor(readonly reason: string, readonly uncertain: boolean) {
    super(reason);
    this.name = 'InstagramMessagingError';
  }
}

function accountNode(id: string) {
  if (!/^\d{1,32}$/.test(id)) throw new InstagramMessagingError('invalid_id', false);
  return id;
}

function validateText(text: string) {
  if (typeof text !== 'string' || !text.trim() || Buffer.byteLength(text, 'utf8') > 1000) {
    throw new InstagramMessagingError('invalid_text', false);
  }
}

function metaUrl(path: string, loginType?: string) {
  try {
    return `${instagramGraphRoot(loginType)}/${path}`;
  } catch {
    throw new InstagramMessagingError('configuration', false);
  }
}

function object(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

async function post(token: string, url: string, body: URLSearchParams | Record<string, unknown>) {
  if (!token) throw new InstagramMessagingError('missing_token', false);
  let response: Response;
  let data: Record<string, unknown> | null;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': body instanceof URLSearchParams ? 'application/x-www-form-urlencoded' : 'application/json',
      },
      body: body instanceof URLSearchParams ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
      cache: 'no-store',
      redirect: 'error',
    });
    data = object(await response.json());
  } catch {
    throw new InstagramMessagingError('uncertain_result', true);
  }

  if (!response.ok || data?.error) {
    // Never include provider error messages or arbitrary fields in exceptions:
    // they can contain user content or credentials. Only an explicit Meta 4xx
    // response with a numeric error code proves the request was rejected.
    const code = object(data?.error)?.code;
    if (response.status >= 400 && response.status < 500 && Number.isSafeInteger(code)) {
      throw new InstagramMessagingError(`meta_http_${response.status}_code_${code}`, false);
    }
    throw new InstagramMessagingError('uncertain_result', true);
  }
  if (!data) throw new InstagramMessagingError('uncertain_result', true);
  return data;
}

export async function subscribeInstagramAutomation(token: string, accountId: string, loginType?: string) {
  const response = await post(token, metaUrl(`${accountNode(accountId)}/subscribed_apps`, loginType), new URLSearchParams({ subscribed_fields: 'messages,comments,live_comments' }));
  if (response.success !== true) throw new InstagramMessagingError('subscription_not_confirmed', true);
}

export async function sendInstagramMessage(token: string, accountId: string, recipient: { id: string } | { comment_id: string }, text: string, quickReplies?: readonly string[], urlButtons?: readonly InstagramUrlButton[], loginType?: string) {
  validateText(text);
  if (quickReplies?.length && (!('id' in recipient) || quickReplies.length > 4 || quickReplies.some(label => !label.trim() || label.length > 20))) throw new InstagramMessagingError('invalid_text', false);
  if (urlButtons?.length && (!('id' in recipient) || quickReplies?.length || !validInstagramButtonMessage(text, urlButtons))) throw new InstagramMessagingError('invalid_text', false);
  const destination = 'id' in recipient ? { id: accountNode(recipient.id) } : { comment_id: accountNode(recipient.comment_id) };
  const message = urlButtons?.length
    ? { attachment: { type: 'template', payload: { template_type: 'button', text, buttons: urlButtons.map(({ title, url }) => ({ type: 'web_url', title, url })) } } }
    : { text, ...(quickReplies?.length ? { quick_replies: quickReplies.map(title => ({ content_type: 'text', title, payload: title })) } : {}) };
  const response = await post(token, metaUrl(`${accountNode(accountId)}/messages`, loginType), { recipient: destination, message });
  if (typeof response.message_id !== 'string' || !response.message_id || response.message_id.length > 1024) {
    throw new InstagramMessagingError('uncertain_result', true);
  }
  return { messageId: response.message_id };
}

export async function sendInstagramCommentReply(token: string, commentId: string, text: string, loginType?: string) {
  validateText(text);
  const response = await post(token, metaUrl(`${accountNode(commentId)}/replies`, loginType), { message: text });
  if (typeof response.id !== 'string' || !/^\d{1,32}$/.test(response.id)) throw new InstagramMessagingError('uncertain_result', true);
  return response.id;
}
