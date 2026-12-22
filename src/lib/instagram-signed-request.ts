import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const MAX_BODY_BYTES = 16 * 1024;
const MAX_META_CLOCK_SKEW_MS = 10 * 60_000;

export class InstagramSignedRequestError extends Error {
  constructor(public readonly status: 400 | 413 | 415 | 503) {
    super('Invalid Instagram signed request');
  }
}

function appSecret(loginType: 'INSTAGRAM' | 'UNIFIED') {
  const secret = (loginType === 'UNIFIED' ? process.env.INSTAGRAM_UNIFIED_APP_SECRET : process.env.INSTAGRAM_OAUTH_CLIENT_SECRET) || '';
  if (!secret || secret.length > 512) throw new InstagramSignedRequestError(503);
  return secret;
}

function hmac(value: string, loginType: 'INSTAGRAM' | 'UNIFIED') {
  return createHmac('sha256', appSecret(loginType)).update(value).digest();
}

export function instagramSubjectHash(instagramId: string) {
  if (!/^\d{1,32}$/.test(instagramId)) throw new InstagramSignedRequestError(400);
  const key = process.env.INSTAGRAM_TOKEN_ENCRYPTION_KEY || '';
  if (!/^[a-f0-9]{64}$/i.test(key)) throw new InstagramSignedRequestError(503);
  // This key already has to remain stable for the lifetime of encrypted portal
  // tokens. Keeping subject hashes independent from Meta's rotatable app secret
  // means callbacks still match existing connections after an app-secret change.
  return createHmac('sha256', Buffer.from(key, 'hex'))
    .update(`instagram-subject:v1:${instagramId}`)
    .digest('hex');
}

function decodeBase64Url(value: string, maxLength: number) {
  if (!value || value.length > maxLength || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new InstagramSignedRequestError(400);
  }
  try {
    return Buffer.from(value, 'base64url');
  } catch {
    throw new InstagramSignedRequestError(400);
  }
}

export function parseInstagramSignedRequest(value: string, loginType: 'INSTAGRAM' | 'UNIFIED' = 'INSTAGRAM') {
  if (typeof value !== 'string' || value.length > MAX_BODY_BYTES) throw new InstagramSignedRequestError(400);
  const parts = value.split('.');
  if (parts.length !== 2) throw new InstagramSignedRequestError(400);
  const [encodedSignature, encodedPayload] = parts;
  const signature = decodeBase64Url(encodedSignature, 128);
  const expected = hmac(encodedPayload, loginType);
  if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) {
    throw new InstagramSignedRequestError(400);
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(decodeBase64Url(encodedPayload, MAX_BODY_BYTES).toString('utf8'));
  } catch (error) {
    if (error instanceof InstagramSignedRequestError) throw error;
    throw new InstagramSignedRequestError(400);
  }
  if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) throw new InstagramSignedRequestError(400);
  const payload = decoded as Record<string, unknown>;
  if (
    payload.algorithm !== 'HMAC-SHA256'
    || typeof payload.user_id !== 'string'
    || !/^\d{1,32}$/.test(payload.user_id)
    || typeof payload.issued_at !== 'number'
    || !Number.isSafeInteger(payload.issued_at)
    || payload.issued_at <= 0
  ) {
    throw new InstagramSignedRequestError(400);
  }
  const issuedAtMs = payload.issued_at * 1000;
  if (!Number.isSafeInteger(issuedAtMs) || issuedAtMs > Date.now() + MAX_META_CLOCK_SKEW_MS) {
    throw new InstagramSignedRequestError(400);
  }
  if (payload.expires !== undefined && (
    typeof payload.expires !== 'number'
    || !Number.isSafeInteger(payload.expires)
    || payload.expires < payload.issued_at
  )) {
    throw new InstagramSignedRequestError(400);
  }
  return {
    subjectId: payload.user_id,
    issuedAt: new Date(issuedAtMs),
    requestHash: createHash('sha256').update(value).digest('hex'),
  };
}

async function readBoundedBody(request: Request) {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        try { await reader.cancel(); } catch { /* The 413 remains authoritative. */ }
        throw new InstagramSignedRequestError(413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, size).toString('utf8');
}

export async function readInstagramSignedRequest(request: Request, loginType: 'INSTAGRAM' | 'UNIFIED' = 'INSTAGRAM') {
  const length = request.headers.get('content-length');
  if (length && (!/^\d+$/.test(length) || Number(length) > MAX_BODY_BYTES)) {
    throw new InstagramSignedRequestError(Number(length) > MAX_BODY_BYTES ? 413 : 400);
  }
  const contentType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'application/x-www-form-urlencoded') throw new InstagramSignedRequestError(415);
  const raw = await readBoundedBody(request);
  const values = new URLSearchParams(raw).getAll('signed_request');
  if (values.length !== 1) throw new InstagramSignedRequestError(400);
  return parseInstagramSignedRequest(values[0], loginType);
}

export function createInstagramDeletionConfirmationCode() {
  return randomBytes(32).toString('hex');
}
