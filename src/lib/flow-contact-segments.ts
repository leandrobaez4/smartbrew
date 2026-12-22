import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { validContactFieldKey } from './flow-contact-fields';

const tag = z.string().trim().min(1).max(50);
const condition = z.discriminatedUnion('type', [
  z.object({ type: z.literal('tag'), value: tag }),
  z.object({ type: z.literal('no-tag'), value: tag }),
  z.object({ type: z.literal('field'), key: z.string().refine(validContactFieldKey), value: z.string().trim().min(1).max(1000) }),
  z.object({ type: z.literal('status'), value: z.enum(['OPEN', 'CLOSED']) }),
  z.object({ type: z.literal('paused'), value: z.boolean() }),
  z.object({ type: z.literal('opted-out'), value: z.boolean() }),
  z.object({ type: z.literal('unread'), value: z.boolean() }),
  z.object({ type: z.literal('assigned'), value: z.boolean() }),
  z.object({ type: z.literal('recent'), days: z.number().int().min(1).max(30) }),
]);
export const segmentConditionsSchema = z.array(condition).min(1).max(8);
export type ContactSegmentCondition = z.infer<typeof condition>;

export function segmentWhere(conditions: unknown, now = new Date()): Prisma.FlowContactWhereInput | null {
  const parsed = segmentConditionsSchema.safeParse(conditions);
  if (!parsed.success) return null;
  return { AND: parsed.data.map((item): Prisma.FlowContactWhereInput => {
    switch (item.type) {
      case 'tag': return { tags: { has: item.value } };
      case 'no-tag': return { NOT: { tags: { has: item.value } } };
      case 'field': return { fields: { path: [item.key], equals: item.value } };
      case 'status': return { status: item.value };
      case 'paused': return { automationPaused: item.value };
      case 'opted-out': return { automationOptedOut: item.value };
      case 'unread': return { unread: item.value };
      case 'assigned': return { assignedMemberId: item.value ? { not: null } : null };
      case 'recent': return { lastInboundAt: { gte: new Date(now.getTime() - item.days * 86400000), lte: now } };
    }
  }) };
}

export function segmentDescription(conditions: unknown) {
  const parsed = segmentConditionsSchema.safeParse(conditions);
  if (!parsed.success) return 'Filtros no disponibles';
  return parsed.data.map(item => {
    switch (item.type) {
      case 'tag': return `Etiqueta: ${item.value}`;
      case 'no-tag': return `Sin etiqueta: ${item.value}`;
      case 'field': return `${item.key} = ${item.value}`;
      case 'status': return item.value === 'OPEN' ? 'Abierta' : 'Cerrada';
      case 'paused': return item.value ? 'Pausada' : 'Automatización disponible';
      case 'opted-out': return item.value ? 'Baja de automatizaciones' : 'Sin solicitud de baja';
      case 'unread': return item.value ? 'Sin leer' : 'Leída';
      case 'assigned': return item.value ? 'Asignada' : 'Sin asignar';
      case 'recent': return `Última interacción: ${item.days} días`;
    }
  }).join(' · ');
}
