import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  createInstagramDeletionConfirmationCode,
  instagramSubjectHash,
  InstagramSignedRequestError,
  parseInstagramSignedRequest,
  readInstagramSignedRequest,
} from './instagram-signed-request';

function signedRequest(payload: Record<string, unknown> = {}, secret = 'instagram-secret') {
  const issuedAt = Math.floor(Date.now() / 1000);
  payload = { algorithm: 'HMAC-SHA256', user_id: '17841400000000000', issued_at: issuedAt, ...payload };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${signature}.${encoded}`;
}

beforeEach(() => {
  vi.stubEnv('INSTAGRAM_OAUTH_CLIENT_SECRET', 'instagram-secret');
  vi.stubEnv('INSTAGRAM_TOKEN_ENCRYPTION_KEY', 'a'.repeat(64));
});
afterEach(() => vi.unstubAllEnvs());

it('validates a Meta signed_request with HMAC-SHA256 before trusting the user ID', () => {
  const value = signedRequest();
  expect(parseInstagramSignedRequest(value)).toEqual({
    subjectId: '17841400000000000',
    issuedAt: expect.any(Date),
    requestHash: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
});

it('isolates the Meta app and Instagram Login signing secrets', () => {
  vi.stubEnv('INSTAGRAM_UNIFIED_APP_SECRET', 'meta-secret');
  const value = signedRequest({}, 'meta-secret');
  expect(parseInstagramSignedRequest(value, 'UNIFIED').subjectId).toBe('17841400000000000');
  expect(() => parseInstagramSignedRequest(value)).toThrow(InstagramSignedRequestError);
  expect(() => parseInstagramSignedRequest(signedRequest(), 'UNIFIED')).toThrow(InstagramSignedRequestError);
});

it.each([
  'malformed',
  signedRequest({ algorithm: 'HMAC-SHA1' }),
  signedRequest({ user_id: '../123' }),
  signedRequest({ user_id: 123 }),
  signedRequest({ issued_at: 'today' }),
  signedRequest({ issued_at: Math.floor(Date.now() / 1000) + 3600 }),
  signedRequest({ expires: 1 }),
  signedRequest({}, 'wrong-secret'),
])('rejects malformed, unsafe, or incorrectly signed payloads', (value) => {
  expect(() => parseInstagramSignedRequest(value)).toThrow(InstagramSignedRequestError);
});

it('accepts only one bounded form-encoded signed_request', async () => {
  const value = signedRequest({ user_id: '123' });
  const body = new URLSearchParams({ signed_request: value });
  await expect(readInstagramSignedRequest(new Request('https://smartbrew.test', {
    method: 'POST',
    body,
  }))).resolves.toEqual({
    subjectId: '123',
    issuedAt: expect.any(Date),
    requestHash: expect.stringMatching(/^[a-f0-9]{64}$/),
  });

  await expect(readInstagramSignedRequest(new Request('https://smartbrew.test', {
    method: 'POST',
    body: value,
    headers: { 'content-type': 'text/plain' },
  }))).rejects.toMatchObject({ status: 415 });

  await expect(readInstagramSignedRequest(new Request('https://smartbrew.test', {
    method: 'POST',
    body: new URLSearchParams([['signed_request', value], ['signed_request', value]]),
  }))).rejects.toMatchObject({ status: 400 });

  await expect(readInstagramSignedRequest(new Request('https://smartbrew.test', {
    method: 'POST',
    body: new URLSearchParams({ signed_request: 'x'.repeat(17 * 1024) }),
  }))).rejects.toMatchObject({ status: 413 });
});

it('enforces the body limit while streaming even without Content-Length', async () => {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(9 * 1024));
      controller.enqueue(new Uint8Array(9 * 1024));
      controller.close();
    },
  });
  const request = new Request('https://smartbrew.test', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: stream,
    duplex: 'half',
  } as RequestInit & { duplex: 'half' });
  await expect(readInstagramSignedRequest(request)).rejects.toMatchObject({ status: 413 });
});

it('rejects invalid and oversized Content-Length values before reading', async () => {
  for (const contentLength of ['bad', String(17 * 1024)]) {
    const request = new Request('https://smartbrew.test', {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'content-length': contentLength,
      },
      body: 'signed_request=x',
    });
    await expect(readInstagramSignedRequest(request)).rejects.toBeInstanceOf(InstagramSignedRequestError);
  }
});

it('creates a random persisted deletion confirmation without user data', () => {
  const first = createInstagramDeletionConfirmationCode();
  const second = createInstagramDeletionConfirmationCode();
  expect(first).toMatch(/^[a-f0-9]{64}$/);
  expect(second).not.toBe(first);
});

it('hashes the app-scoped subject with the stable token key, not the rotatable app secret', () => {
  const first = instagramSubjectHash('17841400000000000');
  vi.stubEnv('INSTAGRAM_OAUTH_CLIENT_SECRET', 'rotated-secret');
  expect(instagramSubjectHash('17841400000000000')).toBe(first);
  expect(first).not.toContain('17841400000000000');
});

it('fails closed when the Instagram app secret is not configured', () => {
  vi.stubEnv('INSTAGRAM_OAUTH_CLIENT_SECRET', '');
  expect(() => parseInstagramSignedRequest(signedRequest())).toThrow(expect.objectContaining({ status: 503 }));
  vi.stubEnv('INSTAGRAM_OAUTH_CLIENT_SECRET', 'instagram-secret');
  vi.stubEnv('INSTAGRAM_TOKEN_ENCRYPTION_KEY', '');
  expect(() => instagramSubjectHash('123')).toThrow(expect.objectContaining({ status: 503 }));
});
