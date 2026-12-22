import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { InstagramMessagingError, sendInstagramCommentReply, sendInstagramMessage, subscribeInstagramAutomation } from './instagram-messaging-api';

beforeEach(() => {
  vi.stubEnv('INSTAGRAM_OAUTH_CLIENT_ID', '123');
  vi.stubEnv('INSTAGRAM_OAUTH_CLIENT_SECRET', 'private-secret');
  vi.stubEnv('INSTAGRAM_OAUTH_API_VERSION', 'v27.0');
  vi.stubEnv('INSTAGRAM_PORTAL_ORIGIN', 'https://www.smartbrew.tech');
  vi.stubEnv('INSTAGRAM_TOKEN_ENCRYPTION_KEY', 'b'.repeat(64));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('subscribes only the selected account to messages, comments and live comments using its own token', async () => {
  const fetchMock = vi.fn().mockResolvedValue(Response.json({ success: true }));
  vi.stubGlobal('fetch', fetchMock);
  await subscribeInstagramAutomation('token-client-a', '111');
  expect(fetchMock).toHaveBeenCalledWith('https://graph.instagram.com/v27.0/111/subscribed_apps', expect.objectContaining({
    method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer token-client-a' }),
  }));
  expect(String(fetchMock.mock.calls[0][1].body)).toBe('subscribed_fields=messages%2Ccomments%2Clive_comments');
});

it('requires an explicit subscription success from Meta', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ success: false })));
  await expect(subscribeInstagramAutomation('token', '111')).rejects.toMatchObject({ reason: 'subscription_not_confirmed' });
});

it('uses the selected account token and ID for direct messages and private replies', async () => {
  const fetchMock = vi.fn().mockResolvedValueOnce(Response.json({ message_id: 'mid-a' })).mockResolvedValueOnce(Response.json({ message_id: 'mid-b' }));
  vi.stubGlobal('fetch', fetchMock);
  await expect(sendInstagramMessage('client-a', '111', { id: '333' }, 'Response A')).resolves.toEqual({ messageId: 'mid-a' });
  await expect(sendInstagramMessage('client-b', '222', { comment_id: '444' }, 'Response B')).resolves.toEqual({ messageId: 'mid-b' });
  expect(fetchMock.mock.calls.map(([url, init]) => [url, init.headers.Authorization, JSON.parse(init.body)])).toEqual([
    ['https://graph.instagram.com/v27.0/111/messages', 'Bearer client-a', { recipient: { id: '333' }, message: { text: 'Response A' } }],
    ['https://graph.instagram.com/v27.0/222/messages', 'Bearer client-b', { recipient: { comment_id: '444' }, message: { text: 'Response B' } }],
  ]);
});

it('uses Instagram Login for public comment replies', async () => {
  const fetchMock = vi.fn().mockResolvedValue(Response.json({ id: '666' }));
  vi.stubGlobal('fetch', fetchMock);
  await expect(sendInstagramCommentReply('client-a', '123', 'Thanks for your interest')).resolves.toBe('666');
  expect(fetchMock).toHaveBeenCalledWith('https://graph.instagram.com/v27.0/123/replies', expect.objectContaining({ method: 'POST', body: '{"message":"Thanks for your interest"}' }));
});

it('classifies only an explicit 4xx Meta rejection as a definitive send failure', async () => {
  const fetchMock = vi.fn().mockResolvedValue(Response.json({ error: { code: 190, message: 'secret payload' } }, { status: 400 }));
  vi.stubGlobal('fetch', fetchMock);
  const send = sendInstagramMessage('private-token', '111', { id: '123' }, 'hello');
  await expect(send).rejects.toThrow('meta_http_400_code_190');
  await expect(send).rejects.toMatchObject({ uncertain: false });
});

it('marks uncertain outcomes so the worker will not retry a possibly sent message', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({ error: { code: 1, message: 'secret' } }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ recipient_id: '123' }))
    .mockRejectedValueOnce(new Error('SECRET'));
  vi.stubGlobal('fetch', fetchMock);
  for (let i = 0; i < 3; i++) {
    await expect(sendInstagramMessage('token', '111', { id: '123' }, 'hello')).rejects.toMatchObject({ reason: 'uncertain_result', uncertain: true });
  }
});

it('rejects invalid destination IDs and overlong UTF-8 text before contacting Meta', async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  await expect(sendInstagramMessage('token', '111', { id: '123' }, '😀'.repeat(251))).rejects.toMatchObject({ reason: 'invalid_text', uncertain: false });
  await expect(sendInstagramMessage('token', '111', { id: '../other' }, 'hello')).rejects.toBeInstanceOf(InstagramMessagingError);
  expect(fetchMock).not.toHaveBeenCalled();
});

it('sends text quick replies to confirmed DM recipients only', async () => {
  const fetchMock = vi.fn().mockResolvedValue(Response.json({ message_id: 'mid-qr' }));
  vi.stubGlobal('fetch', fetchMock);
  await expect(sendInstagramMessage('token', '111', { id: '333' }, 'Elegí', ['Precio', 'Ayuda'])).resolves.toEqual({ messageId: 'mid-qr' });
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ recipient: { id: '333' }, message: { text: 'Elegí', quick_replies: ['Precio', 'Ayuda'].map(title => ({ content_type: 'text', title, payload: title })) } });
  await expect(sendInstagramMessage('token', '111', { comment_id: '444' }, 'Elegí', ['Precio'])).rejects.toMatchObject({ reason: 'invalid_text' });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('sends one native button template with up to 3 HTTPS link buttons to confirmed direct recipients', async () => {
  const fetchMock = vi.fn().mockResolvedValue(Response.json({ message_id: 'mid-web' }));
  vi.stubGlobal('fetch', fetchMock);
  const buttons = [{ title: 'Comprar', url: 'https://example.test/shop' }, { title: 'Ver más', url: 'https://example.test/items' }];
  await expect(sendInstagramMessage('token', '111', { id: '333' }, 'Elegí una opción', undefined, buttons)).resolves.toEqual({ messageId: 'mid-web' });
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ recipient: { id: '333' }, message: { attachment: { type: 'template', payload: { template_type: 'button', text: 'Elegí una opción', buttons: buttons.map(button => ({ type: 'web_url', ...button })) } } } });
  await expect(sendInstagramMessage('token', '111', { comment_id: '444' }, 'Elegí', undefined, buttons)).rejects.toMatchObject({ reason: 'invalid_text' });
  await expect(sendInstagramMessage('token', '111', { id: '333' }, 'Elegí', ['Precio'], buttons)).rejects.toMatchObject({ reason: 'invalid_text' });
  await expect(sendInstagramMessage('token', '111', { id: '333' }, 'Elegí', undefined, [{ title: 'Abrir', url: 'http://example.test' }])).rejects.toMatchObject({ reason: 'invalid_text' });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('routes Unified tokens exclusively to the explicit account on Facebook Graph', async () => {
  vi.stubEnv('INSTAGRAM_UNIFIED_API_VERSION', 'v27.0');
  vi.stubEnv('INSTAGRAM_OAUTH_API_VERSION', 'v21.0');
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({ success: true }))
    .mockResolvedValueOnce(Response.json({ message_id: 'dm' }))
    .mockResolvedValueOnce(Response.json({ message_id: 'private' }))
    .mockResolvedValueOnce(Response.json({ id: '111' }));
  vi.stubGlobal('fetch', fetchMock);
  await subscribeInstagramAutomation('system-token', '101', 'UNIFIED');
  await sendInstagramMessage('system-token', '101', { id: '999' }, 'Hola', undefined, undefined, 'UNIFIED');
  await sendInstagramMessage('system-token', '101', { comment_id: '333' }, 'Hola', undefined, undefined, 'UNIFIED');
  await sendInstagramCommentReply('system-token', '333', 'Gracias', 'UNIFIED');
  expect(fetchMock.mock.calls.map(([url, init]) => [url, init.headers.Authorization])).toEqual([
    ['https://graph.facebook.com/v27.0/101/subscribed_apps', 'Bearer system-token'],
    ['https://graph.facebook.com/v27.0/101/messages', 'Bearer system-token'],
    ['https://graph.facebook.com/v27.0/101/messages', 'Bearer system-token'],
    ['https://graph.facebook.com/v27.0/333/replies', 'Bearer system-token'],
  ]);
  expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ recipient: { comment_id: '333' }, message: { text: 'Hola' } });
});
