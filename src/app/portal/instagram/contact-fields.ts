import type { Prisma } from '@prisma/client';

import { validContactFieldKey } from '../../../lib/flow-contact-fields';
export { validContactFieldKey } from '../../../lib/flow-contact-fields';

export function visibleContactFields(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([key, item]) => validContactFieldKey(key) && typeof item === 'string'));
}

export function contactSegment(query: string): Prisma.FlowContactWhereInput | null {
  if (query.startsWith('tag:')) {
    const tag = query.slice(4).trim();
    return tag ? { tags: { has: tag } } : null;
  }
  if (query.startsWith('campo:')) {
    const index = query.indexOf('=', 6);
    if (index < 0) return null;
    const key = query.slice(6, index).trim();
    const value = query.slice(index + 1).trim();
    if (!validContactFieldKey(key) || !value) return null;
    return { fields: { path: [key], equals: value } };
  }
  return null;
}
