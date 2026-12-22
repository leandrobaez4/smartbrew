'use server';

import type { Prisma } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { portalDb } from '@/lib/portal';
import { authorizeFlowWorkspace, requireFlowWorkspace } from '@/lib/flow-workspace';
import { validInstagramAutomatedReplyText } from '@/lib/instagram-automation-events';

const managers = ['OWNER', 'ADMIN', 'EDITOR'] as const;
type State = { message: string; success?: boolean };
const field = (form: FormData, key: string) => String(form.get(key) ?? '').trim();
const refresh = () => revalidatePath('/portal/instagram');

async function manageConnection(form: FormData, operation: (tx: Prisma.TransactionClient, connectionId: string) => Promise<void>): Promise<State> {
  const context = await requireFlowWorkspace();
  const connectionId = field(form, 'connectionId');
  if (!context.canManage || context.review || !connectionId || field(form, 'workspaceId') !== context.workspaceId) return { message: 'No tenés permisos para modificar este espacio.' };
  try {
    await portalDb.$transaction(async tx => {
      if (!await authorizeFlowWorkspace(tx, context, managers)) throw new Error('forbidden');
      const connection = await tx.instagramConnection.findUnique({ where: { memberId: context.ownerId }, select: { id: true } });
      if (connection?.id !== connectionId) throw new Error('changed');
      await operation(tx, connectionId);
    });
    refresh();
    return { message: 'Cambios guardados.', success: true };
  } catch { return { message: 'No se pudo guardar. Revisá los datos y actualizá la página.' }; }
}

export async function saveAiSettings(_state: State, form: FormData): Promise<State> {
  const enabled = field(form, 'enabled') === 'yes';
  if (enabled && (!process.env.OPENAI_API_KEY || field(form, 'confirm') !== 'yes')) return { message: 'Confirmá el uso de IA. La configuración de OpenAI debe estar disponible.' };
  return manageConnection(form, async (tx, connectionId) => {
    await tx.flowAiSettings.upsert({ where: { connectionId }, create: { connectionId, enabled }, update: { enabled } });
  });
}

export async function saveKnowledge(_state: State, form: FormData): Promise<State> {
  const question = field(form, 'question');
  const answer = field(form, 'answer');
  const id = field(form, 'id');
  const enabled = field(form, 'enabled') === 'yes';
  if (!question || question.length > 240 || !validInstagramAutomatedReplyText(answer)) return { message: 'Ingresá una consulta de hasta 240 caracteres y una respuesta de hasta 1000 bytes, incluido el aviso automático.' };
  return manageConnection(form, async (tx, connectionId) => {
    const data = { question, answer, enabled };
    if (id) {
      if (!(await tx.flowKnowledgeEntry.updateMany({ where: { id, connectionId }, data })).count) throw new Error('changed');
    } else {
      if (await tx.flowKnowledgeEntry.count({ where: { connectionId } }) >= 80) throw new Error('limit');
      await tx.flowKnowledgeEntry.create({ data: { connectionId, ...data } });
    }
  });
}

export async function removeKnowledge(_state: State, form: FormData): Promise<State> {
  if (field(form, 'confirm') !== 'yes') return { message: 'Confirmá que querés eliminar esta entrada.' };
  return manageConnection(form, async (tx, connectionId) => {
    await tx.flowKnowledgeEntry.deleteMany({ where: { connectionId, id: field(form, 'id') } });
  });
}

function validLink(value: string) {
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password && Boolean(url.hostname) && value.length <= 500; } catch { return false; }
}

export async function saveCatalogProduct(_state: State, form: FormData): Promise<State> {
  const name = field(form, 'name');
  const description = field(form, 'description');
  const price = field(form, 'price');
  const availability = field(form, 'availability');
  const url = field(form, 'url');
  const mediaId = field(form, 'mediaId');
  const id = field(form, 'id');
  if (!name || name.length > 120 || description.length > 450 || price.length > 70 || availability.length > 70 || !validLink(url) || (mediaId && !/^\d{1,32}$/.test(mediaId)) || !validInstagramAutomatedReplyText([name, description, price && `Precio: ${price}`, availability && `Disponibilidad: ${availability}`, url].filter(Boolean).join('\n'))) return { message: 'Revisá el nombre, descripción, URL HTTPS y el ID numérico opcional de la publicación. La respuesta completa debe caber en 1000 bytes.' };
  return manageConnection(form, async (tx, connectionId) => {
    const data = { name, description, price: price || null, availability: availability || null, url, mediaId: mediaId || null };
    if (id) {
      if (!(await tx.flowCatalogProduct.updateMany({ where: { id, connectionId }, data })).count) throw new Error('changed');
    } else {
      if (await tx.flowCatalogProduct.count({ where: { connectionId } }) >= 500) throw new Error('limit');
      await tx.flowCatalogProduct.create({ data: { connectionId, ...data } });
    }
  });
}

export async function removeCatalogProduct(_state: State, form: FormData): Promise<State> {
  if (field(form, 'confirm') !== 'yes') return { message: 'Confirmá que querés eliminar este producto.' };
  return manageConnection(form, async (tx, connectionId) => {
    await tx.flowCatalogProduct.deleteMany({ where: { connectionId, id: field(form, 'id') } });
  });
}

export async function testKnowledge(_state: State, form: FormData): Promise<State> {
  const text = field(form, 'query');
  if (!text || text.length > 1000) return { message: 'Ingresá una consulta de prueba de hasta 1000 caracteres.' };
  const context = await requireFlowWorkspace();
  if (context.review || !context.canManage || field(form, 'workspaceId') !== context.workspaceId) return { message: 'No tenés permiso para probar la IA de este negocio.' };
  try {
    const connection = await portalDb.$transaction(async tx => {
      if (!await authorizeFlowWorkspace(tx, context, managers)) return null;
      return tx.instagramConnection.findFirst({ where: { id: field(form, 'connectionId'), memberId: context.ownerId }, select: { id: true, flowAiSettings: { select: { enabled: true } } } });
    });
    if (!connection?.flowAiSettings?.enabled || !process.env.OPENAI_API_KEY) return { message: 'Activá la IA en este espacio para realizar la prueba.' };
    const { resolveFlowAnswer } = await import('@/lib/flow-ai');
    const answer = await resolveFlowAnswer(connection.id, text);
    return answer ? { message: answer, success: true } : { message: 'No se encontró una respuesta aprobada para la consulta, o el proveedor no está disponible.' };
  } catch { return { message: 'No pudimos completar la prueba.' }; }
}
