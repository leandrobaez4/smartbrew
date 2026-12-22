import type { Prisma } from '@prisma/client';

import { validContactFieldKey } from '../../../lib/flow-contact-fields';
export { validContactFieldKey, visibleContactFields } from '../../../lib/flow-contact-fields';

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
