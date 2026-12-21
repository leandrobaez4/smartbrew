import { beforeEach, expect, it, vi } from 'vitest';
const m = vi.hoisted(() => ({ find: vi.fn(), meta: vi.fn(), log: vi.fn(), credential: vi.fn() }));
vi.mock('@prisma/client', () => ({ PrismaClient: class { publication = { findFirst: m.find }; } }));
vi.mock('@/lib/logger', () => ({ logSystemEvent: m.log }));
vi.mock('@/lib/meta-api', () => ({ requestMeta: m.meta, getMetaErrorDetails: () => ({ message: 'error' }) }));
vi.mock('./smartbrew-instagram-credential', () => ({ getSmartBrewInstagramCredential: m.credential }));
import { instagramCatalogUrl, instagramProductReply, processInstagramComment, sendInstagramPrivateReply, sendInstagramDirectMessage, sendInstagramPublicCommentReply } from './instagram-bot';
beforeEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });

it('uses the production catalog instead of APP_URL and keeps the affiliate link', () => {
  vi.stubEnv('APP_URL', 'https://smartbrew-rouge.vercel.app');
  expect(instagramCatalogUrl()).toBe('https://www.smartbrew.tech/productos');
  const message = instagramProductReply('leandro.baez1', {
    id: 'product-123', title: 'Cafetera Smart', affiliateUrl: 'https://meli.la/oferta',
  });
  expect(message).toContain('https://meli.la/oferta');
  expect(message).toContain('https://www.smartbrew.tech/productos/product-123');
  expect(message).not.toContain('https://www.smartbrew.tech/productos\n');
  expect(message).not.toContain('smartbrew-rouge.vercel.app');
});

it('allows an explicit production catalog override without a trailing slash', () => {
  vi.stubEnv('INSTAGRAM_CATALOG_URL', 'https://smartbrew.tech/productos/');
  expect(instagramCatalogUrl()).toBe('https://smartbrew.tech/productos');
});
it.each(['quiero', 'precio', 'link', 'yo', 'no quiero info', 'gracias por la info', 'la info es incorrecta', 'no quiero infs', 'gracias por la inf', 'fin', 'influencer', '', '   '])('ignores comments that are not information requests: %s', async text => {
  await processInstagramComment({ value: { id: 'comment', text, media: { id: 'media' }, from: { id: 'visitor' } } });
  expect(m.find).not.toHaveBeenCalled();
  expect(m.meta).not.toHaveBeenCalled();
});
it.each(['Info', 'INFO', ' info ', 'Info!', 'Info por favor', 'infoooooo', 'más info', '¿Me pasás información?', 'Hola, quisiera más información del producto, gracias', 'inf', 'infs', 'ifno', 'me pasas inf porfa', 'quiero saber más'])('accepts natural information requests: %s', async text => {
  // The token is intentionally absent: matching must reach product lookup,
  // while this isolated test must never send a real message.
  m.find.mockRejectedValue(new Error('lookup reached'));
  await expect(processInstagramComment({ value: { id: 'comment', text, media: { id: 'media' }, from: { id: 'visitor' } } })).rejects.toThrow('lookup reached');
  expect(m.find).toHaveBeenCalledTimes(1);
});

it('uses the current managed token for both comment replies and direct messages', async () => {
  vi.stubEnv('INSTAGRAM_ACCOUNT_ID', '123');
  vi.stubEnv('META_GRAPH_API_BASE_URL', 'https://graph.facebook.com');
  vi.stubEnv('META_GRAPH_API_VERSION', 'v21.0');
  vi.stubEnv('INSTAGRAM_OAUTH_API_VERSION', 'v26.0');
  m.credential.mockResolvedValueOnce({ token: 'token-1', managed: true }).mockResolvedValueOnce({ token: 'token-2', managed: true }).mockResolvedValueOnce({ token: 'token-3', managed: true });
  await sendInstagramPrivateReply('456', 'reply');
  await sendInstagramPublicCommentReply('456', 'public reply');
  await sendInstagramDirectMessage('789', 'direct message');
  expect(m.meta.mock.calls.map(call => [call[1], call[2].headers.Authorization])).toEqual([
    ['https://graph.instagram.com/v26.0/123/messages', 'Bearer token-1'],
    ['https://graph.instagram.com/v26.0/456/replies', 'Bearer token-2'],
    ['https://graph.instagram.com/v26.0/123/messages', 'Bearer token-3'],
  ]);
});

it.each(['Info por favor', 'infoooooo', 'inf', 'infs', 'inof'])('responds to %s with the linked product using managed credentials', async text => {
  vi.stubEnv('INSTAGRAM_ACCOUNT_ID', '123');
  vi.stubEnv('INSTAGRAM_OAUTH_API_VERSION', 'v26.0');
  m.find.mockResolvedValue({ draft: { product: { id: 'cafetera', title: 'Cafetera Smart', affiliateUrl: 'https://meli.la/oferta' } } });
  m.credential.mockResolvedValue({ token: 'renewed-token', managed: true });
  await processInstagramComment({ value: { id: '456', text, media: { id: '789' }, from: { id: '999', username: 'cafe' } } });
  expect(m.meta.mock.calls.map(call => [call[1], call[2].headers.Authorization])).toEqual([
    ['https://graph.instagram.com/v26.0/123/messages', 'Bearer renewed-token'],
    ['https://graph.instagram.com/v26.0/456/replies', 'Bearer renewed-token'],
  ]);
  const dm = JSON.parse(m.meta.mock.calls[0][2].body);
  expect(dm.recipient).toEqual({ comment_id: '456' });
  expect(dm.message.text).toContain('https://www.smartbrew.tech/productos/cafetera');
  expect(dm.message.text).toContain('https://meli.la/oferta');
});

it('preserves the configured Graph endpoint for a legacy token', async () => {
  vi.stubEnv('INSTAGRAM_ACCOUNT_ID', '123');
  vi.stubEnv('META_GRAPH_API_BASE_URL', 'https://graph.facebook.com');
  vi.stubEnv('META_GRAPH_API_VERSION', 'v21.0');
  m.credential.mockResolvedValue({ token: 'legacy-token', managed: false });
  await sendInstagramPrivateReply('456', 'reply');
  expect(m.meta).toHaveBeenCalledWith(expect.any(String), 'https://graph.facebook.com/v21.0/123/messages', expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer legacy-token' }) }));
});

it('does not send with an expired managed credential or fall back to the environment', async () => {
  vi.stubEnv('INSTAGRAM_ACCOUNT_ID', '123');
  vi.stubEnv('INSTAGRAM_ACCESS_TOKEN', 'legacy-token');
  m.credential.mockRejectedValue(new Error('Reconectar Instagram'));
  await expect(sendInstagramPrivateReply('456', 'reply')).rejects.toThrow('Reconectar Instagram');
  expect(m.meta).not.toHaveBeenCalled();
});
