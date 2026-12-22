'use server';

import type { Prisma } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { portalDb } from '@/lib/portal';
import { requireFlowWorkspace, authorizeFlowWorkspace, FLOW_WORKSPACE_MANAGERS } from '@/lib/flow-workspace';
import { validateFlowGraph } from '@/lib/flow-engine-graph';

export async function saveFlow(form: FormData): Promise<{ ok: boolean; id?: string; updatedAt?: string; message: string }> {
  const context = await requireFlowWorkspace();
  if (context.review || !context.canManage || context.workspaceId !== form.get('workspaceId')) return { ok: false, message: 'El espacio o permiso cambió. Actualizá la página.' };
  const title = String(form.get('title') || '').trim();
  const id = String(form.get('id') || '');
  const connectionId = String(form.get('connectionId') || '');
  const expected = String(form.get('updatedAt') || '');
  const operation = String(form.get('operation') || '');
  const raw = String(form.get('graph') || '');
  if (!title || title.length > 120 || connectionId.length > 128 || id.length > 128 || raw.length > 80_000 || !['draft', 'publish', 'pause'].includes(operation)) return { ok: false, message: 'Revisá los datos de la automatización.' };
  let draft: unknown;
  try { draft = JSON.parse(raw); } catch { return { ok: false, message: 'El flujo no es válido.' }; }
  const parsed = validateFlowGraph(draft);
  if (!parsed.graph) return { ok: false, message: parsed.error };
  const graph = parsed.graph as Prisma.InputJsonValue;
  try {
    const result = await portalDb.$transaction(async tx => {
      if (!await authorizeFlowWorkspace(tx, context, FLOW_WORKSPACE_MANAGERS)) throw Error('access');
      const connection = await tx.instagramConnection.findFirst({ where: { id: connectionId, memberId: context.ownerId } });
      if (!connection) throw Error('connection');
      let automation;
      if (id) {
        automation = await tx.flowAutomation.findFirst({ where: { id, connectionId } });
        if (!automation || automation.updatedAt.toISOString() !== expected) throw Error('stale');
        automation = await tx.flowAutomation.update({ where: { id }, data: { title, draft: graph, ...(operation === 'pause' ? { enabled: false } : {}) } });
      } else {
        if (operation === 'pause') throw Error('stale');
        if (await tx.flowAutomation.count({ where: { connectionId } }) >= 50) throw Error('limit');
        automation = await tx.flowAutomation.create({ data: { connectionId, title, draft: graph } });
      }
      if (operation === 'pause') await tx.flowRun.updateMany({ where: { automationId: automation.id, status: { in: ['READY', 'DELAYED', 'WAITING'] } }, data: { status: 'CANCELLED', currentNode: null, lastText: null, dueAt: null } });
      if (operation === 'publish') {
        const versions = await tx.flowVersion.aggregate({ where: { automationId: automation.id }, _max: { number: true } });
        const version = await tx.flowVersion.create({ data: { automationId: automation.id, number: (versions._max.number ?? 0) + 1, graph } });
        automation = await tx.flowAutomation.update({ where: { id: automation.id }, data: { publishedVersionId: version.id, enabled: true } });
      }
      return automation;
    });
    revalidatePath('/portal/instagram');
    return { ok: true, id: result.id, updatedAt: result.updatedAt.toISOString(), message: operation === 'publish' ? 'Versión publicada. Las respuestas dependen de la conexión y el interruptor general.' : operation === 'pause' ? 'Automatización pausada.' : 'Borrador guardado.' };
  } catch (error) {
    return { ok: false, message: error instanceof Error && error.message === 'limit' ? 'El límite es de 50 automatizaciones por cuenta.' : 'No pudimos guardar el flujo. Verificá tus permisos y actualizá la página.' };
  }
}
