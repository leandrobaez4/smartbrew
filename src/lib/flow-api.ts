import type { Prisma } from '@prisma/client';
import { portalDb } from './portal';
import { hashSecret, randomSecret } from './portal-crypto';
import { readFlowAnalytics } from './flow-analytics';
import { visibleContactFields } from './flow-contact-fields';

export const FLOW_API_MAX_KEYS = 10;
export const FLOW_API_RATE_LIMIT = 60;
export const FLOW_API_SCOPES = ['CONTACTS', 'CATALOG', 'ANALYTICS'] as const;
const scopeByResource = { contacts: 'CONTACTS', catalog: 'CATALOG', analytics: 'ANALYTICS' } as const;
type Resource = keyof typeof scopeByResource;
type ApiResult = { status: number; body: unknown; retryAfter?: number };

export function issueFlowApiToken() {
  const token = `sbf_${randomSecret()}`;
  return { token, tokenHash: hashSecret(token), prefix: token.slice(0, 12) };
}

function bearerHash(header: string | null) {
  const token = header?.match(/^Bearer (sbf_[a-f0-9]{64})$/i)?.[1];
  return token ? hashSecret(token) : null;
}

function isResource(value: string): value is Resource {
  return Object.hasOwn(scopeByResource, value);
}

function error(status: number, code: string): ApiResult {
  return { status, body: { error: code } };
}

function pageParams(params: URLSearchParams) {
  const limit = params.get('limit') ?? '50';
  const cursor = params.get('cursor');
  if (!/^[1-9][0-9]{0,2}$/.test(limit) || Number(limit) > 100 || (cursor !== null && !/^[a-zA-Z0-9_-]{1,128}$/.test(cursor))) return null;
  return { take: Number(limit), cursor };
}

function paginate<T extends { id: string }>(rows: T[], take: number) {
  const items = rows.slice(0, take);
  return { items, nextCursor: rows.length > take ? items[items.length - 1].id : null };
}

async function readResource(tx: Prisma.TransactionClient, resource: Resource, connectionId: string, authorizationAt: Date, params: URLSearchParams, now: Date): Promise<ApiResult> {
  if (resource === 'analytics') {
    const requested = params.get('period') ?? '30';
    if (!['7', '14', '30'].includes(requested)) return error(400, 'invalid_period');
    const period = Number(requested) as 7 | 14 | 30;
    const { since, clickSince, metrics } = await readFlowAnalytics(connectionId, authorizationAt, period, now, tx, true);
    return { status: 200, body: { period, since, clickSince, now, metrics } };
  }

  const page = pageParams(params);
  if (!page) return error(400, 'invalid_pagination');
  const where = { connectionId, ...(page.cursor ? { id: { gt: page.cursor } } : {}) };
  const orderBy = { id: 'asc' } as const;
  const take = page.take + 1;

  if (resource === 'contacts') {
    const rows = await tx.flowContact.findMany({ where: { ...where, authorizationAt }, orderBy, take, select: {
      id: true, displayName: true, tags: true, status: true, fields: true, automationPaused: true, automationOptedOut: true, lastInboundAt: true, createdAt: true, updatedAt: true,
    } });
    const contacts = rows.map(({ fields, ...contact }) => ({ ...contact, fields: visibleContactFields(fields) }));
    return { status: 200, body: paginate(contacts, page.take) };
  }

  const products = await tx.flowCatalogProduct.findMany({ where, orderBy, take, select: {
    id: true, name: true, description: true, price: true, availability: true, url: true, createdAt: true, updatedAt: true,
  } });
  return { status: 200, body: paginate(products, page.take) };
}

export async function readFlowApi(resource: string, header: string | null, params: URLSearchParams, now = new Date()): Promise<ApiResult> {
  const tokenHash = bearerHash(header);
  if (!tokenHash) return error(401, 'invalid_key');
  if (!isResource(resource)) return error(404, 'resource_not_found');

  return portalDb.$transaction(async tx => {
    const candidate = await tx.flowApiKey.findUnique({ where: { tokenHash }, select: { id: true, createdById: true, expiresAt: true, revokedAt: true, connection: { select: { memberId: true } } } });
    if (!candidate || candidate.revokedAt || candidate.expiresAt <= now) return error(401, 'invalid_key');
    const ownerId = candidate.connection.memberId;

    // Match the lock ordering used by browser workspace mutations. Revocation,
    // membership changes and reauthorization serialize with these reads.
    for (const id of [...new Set([ownerId, candidate.createdById])].sort()) {
      const active = await tx.portalMember.updateMany({ where: { id, disabled: false, reviewExpiresAt: null, ...(id === ownerId ? { ownsFlowWorkspace: true } : {}) }, data: { loginAttempts: { increment: 0 } } });
      if (!active.count) return error(401, 'invalid_key');
    }

    const key = await tx.flowApiKey.findUnique({ where: { id: candidate.id }, select: {
      id: true, createdById: true, authorizationAt: true, scopes: true, expiresAt: true, revokedAt: true, connectionId: true, rateWindowStart: true, requestCount: true,
      connection: { select: { authorizedAt: true, memberId: true } },
    } });
    if (!key || key.revokedAt || key.expiresAt <= now || key.connection.memberId !== ownerId || key.authorizationAt.getTime() !== key.connection.authorizedAt.getTime()) return error(401, 'invalid_key');
    if (key.createdById !== ownerId) {
      const role = await tx.flowWorkspaceMembership.findUnique({ where: { workspaceId_memberId: { workspaceId: ownerId, memberId: key.createdById } }, select: { role: true } });
      if (role?.role !== 'ADMIN') return error(401, 'invalid_key');
    }

    const elapsed = now.getTime() - key.rateWindowStart.getTime();
    const reset = elapsed >= 60_000;
    if (!reset && key.requestCount >= FLOW_API_RATE_LIMIT) return { ...error(429, 'rate_limit'), retryAfter: Math.min(60, Math.max(1, Math.ceil((60_000 - elapsed) / 1000))) };
    await tx.flowApiKey.update({ where: { id: key.id }, data: { requestCount: reset ? 1 : { increment: 1 }, ...(reset ? { rateWindowStart: now } : {}), lastUsedAt: now } });
    if (!key.scopes.includes(scopeByResource[resource])) return error(403, 'insufficient_scope');
    return readResource(tx, resource, key.connectionId, key.authorizationAt, params, now);
  });
}
