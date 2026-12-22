'use server';

import type { Prisma } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { portalDb } from '@/lib/portal';
import { requireFlowWorkspace, authorizeFlowWorkspace, FLOW_WORKSPACE_MANAGERS } from '@/lib/flow-workspace';
import { hasAutomationScopes } from '@/lib/instagram-login';
import { validateFlowGraph } from '@/lib/flow-engine-graph';
import { cancelPendingAutomationRuns, hasPendingNextPost, setAutomationArchived } from '@/lib/flow-organization';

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
      if (operation === 'publish' && parsed.graph.trigger.kind === 'LIVE_COMMENT' && !hasAutomationScopes(connection.grantedScopes, connection.loginType)) throw Error('live_scopes');
      let automation;
      if (id) {
        automation = await tx.flowAutomation.findFirst({ where: { id, connectionId } });
        if (!automation || automation.archivedAt || automation.updatedAt.toISOString() !== expected) throw Error('stale');
        if (operation === 'publish' && !automation.enabled && await tx.flowRun.count({ where: { automationId: automation.id, status: 'PROCESSING' } })) throw Error('processing');
        automation = await tx.flowAutomation.update({ where: { id }, data: { title, draft: graph, ...(operation === 'pause' ? { enabled: false } : {}) } });
      } else {
        if (operation === 'pause') throw Error('stale');
        if (await tx.flowAutomation.count({ where: { connectionId, archivedAt: null } }) >= 50) throw Error('limit');
        automation = await tx.flowAutomation.create({ data: { connectionId, title, draft: graph } });
      }
      if (operation === 'pause') await cancelPendingAutomationRuns(tx, automation.id);
      if (operation === 'publish') {
        if (parsed.graph.trigger.nextPost && await hasPendingNextPost(tx, connectionId, automation.id)) throw Error('next_post_exists');
        const versions = await tx.flowVersion.aggregate({ where: { automationId: automation.id }, _max: { number: true } });
        const version = await tx.flowVersion.create({ data: { automationId: automation.id, number: (versions._max.number ?? 0) + 1, graph } });
        automation = await tx.flowAutomation.update({ where: { id: automation.id }, data: { publishedVersionId: version.id, enabled: true, nextMediaId: null } });
      }
      return automation;
    });
    revalidatePath('/portal/instagram');
    return { ok: true, id: result.id, updatedAt: result.updatedAt.toISOString(), message: operation === 'publish' ? 'Versión publicada. Las respuestas dependen de la conexión y el interruptor general.' : operation === 'pause' ? 'Automatización pausada.' : 'Borrador guardado.' };
  } catch (error) {
    const reason = error instanceof Error ? error.message : '';
    return { ok: false, message: reason === 'processing' ? 'Hay una ejecución terminando. Esperá unos segundos y publicá de nuevo.' : reason === 'next_post_exists' ? 'Ya tenés un flujo esperando la próxima publicación. Pausalo o esperá a que se vincule.' : reason === 'live_scopes' ? 'Actualizá la autorización de Instagram con permisos de mensajes y comentarios antes de publicar.' : reason === 'limit' ? 'El límite es de 50 automatizaciones sin archivar por cuenta.' : 'No pudimos guardar el flujo. Verificá tus permisos y actualizá la página.' };
  }
}

export async function organizeFlow(form: FormData): Promise<{ ok: boolean; message: string }> {
  const context = await requireFlowWorkspace();
  if (context.review || !context.canManage || context.workspaceId !== form.get('workspaceId')) return { ok: false, message: 'El espacio o permiso cambió. Actualizá la página.' };
  const operation = String(form.get('operation') || '');
  const connectionId = String(form.get('connectionId') || '');
  const id = String(form.get('id') || '');
  const folderId = String(form.get('folderId') || '');
  const name = String(form.get('name') || '').trim();
  const expected = String(form.get('updatedAt') || '');
  if ([connectionId, id, folderId, expected].some(value => value.length > 128) || name.length > 60) return { ok: false, message: 'Revisá los datos ingresados.' };
  try {
    await portalDb.$transaction(async tx => {
      if (!await authorizeFlowWorkspace(tx, context, FLOW_WORKSPACE_MANAGERS)) throw Error('access');
      if (!await tx.instagramConnection.findFirst({ where: { id: connectionId, memberId: context.ownerId }, select: { id: true } })) throw Error('connection');
      switch (operation) {
        case 'archive':
        case 'restore':
          return setAutomationArchived(tx, connectionId, id, operation === 'archive', expected);
        case 'move': {
          if (folderId && !await tx.flowFolder.findFirst({ where: { id: folderId, connectionId } })) throw Error('stale');
          const result = await tx.flowAutomation.updateMany({ where: { id, connectionId, archivedAt: null, updatedAt: new Date(expected) }, data: { folderId: folderId || null } });
          if (!result.count) throw Error('stale');
          return;
        }
        case 'create-folder':
        case 'rename-folder': {
          if (!name || await tx.flowFolder.findFirst({ where: { connectionId, name: { equals: name, mode: 'insensitive' }, ...(operation === 'rename-folder' ? { id: { not: folderId } } : {}) } })) throw Error('folder_name');
          if (operation === 'create-folder') {
            if (await tx.flowFolder.count({ where: { connectionId } }) >= 50) throw Error('folder_limit');
            await tx.flowFolder.create({ data: { name, connectionId } });
          } else if (!(await tx.flowFolder.updateMany({ where: { id: folderId, connectionId }, data: { name } })).count) throw Error('stale');
          return;
        }
        case 'remove-folder': {
          if (!(await tx.flowFolder.deleteMany({ where: { id: folderId, connectionId } })).count) throw Error('stale');
          return;
        }
        default: throw Error('operation');
      }
    });
    revalidatePath('/portal/instagram');
    return { ok: true, message: operation === 'restore' ? 'Automatización restaurada y pausada.' : operation === 'archive' ? 'Automatización archivada.' : 'Organización actualizada.' };
  } catch (error) {
    const reason = error instanceof Error ? error.message : '';
    return { ok: false, message: reason === 'processing' ? 'Hay una ejecución enviando un mensaje. Esperá unos segundos e intentá archivar de nuevo.' : reason === 'folder_name' ? 'Ingresá un nombre de carpeta que no exista.' : reason === 'folder_limit' ? 'El límite es de 50 carpetas por cuenta.' : reason === 'limit' ? 'El límite es de 50 automatizaciones sin archivar.' : 'No pudimos aplicar el cambio. Actualizá la página y volvé a intentar.' };
  }
}
