'use server';

import type { Prisma } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { portalDb } from '@/lib/portal';
import { authorizeFlowWorkspace, FLOW_WORKSPACE_MANAGERS, requireFlowWorkspace } from '@/lib/flow-workspace';
import { buildQuickCampaign } from '@/lib/flow-quick-campaign';
import { validateFlowGraph } from '@/lib/flow-engine-graph';
import { hasAutomationScopes } from '@/lib/instagram-login';
import { hasPendingNextPost } from '@/lib/flow-organization';

export async function saveQuickCampaign(form: FormData): Promise<{ ok: boolean; id?: string; folderId?: string; message: string }> {
  const context = await requireFlowWorkspace();
  if (context.review || !context.canManage || context.workspaceId !== form.get('workspaceId')) return { ok: false, message: 'El espacio o permiso cambió.' };
  const connectionId = String(form.get('connectionId') ?? '');
  const operation = String(form.get('operation') ?? '');
  const raw = String(form.get('campaign') ?? '');
  if (!['draft','publish'].includes(operation) || raw.length > 30_000 || connectionId.length > 120) return { ok: false, message: 'Revisá los datos de la campaña.' };
  let campaign;
  try { campaign = buildQuickCampaign(JSON.parse(raw)); } catch { return { ok: false, message: 'La campaña no es válida.' }; }
  if (!campaign.drafts) return { ok: false, message: campaign.error };
  const drafts = campaign.drafts;
  try {
    const result = await portalDb.$transaction(async tx => {
      if (!await authorizeFlowWorkspace(tx, context, FLOW_WORKSPACE_MANAGERS)) throw Error('access');
      const connection = await tx.instagramConnection.findFirst({ where: { id: connectionId, memberId: context.ownerId }, select: { id: true, grantedScopes: true, loginType: true } });
      if (!connection) throw Error('changed');
      if (operation === 'publish' && drafts.some(draft => draft.graph.trigger.kind === 'LIVE_COMMENT') && !hasAutomationScopes(connection.grantedScopes, connection.loginType)) throw Error('live_scopes');
      if (await tx.flowAutomation.count({ where: { connectionId, archivedAt: null } }) + drafts.length > 50) throw Error('limit');
      if (operation === 'publish' && drafts.some(draft => draft.graph.trigger.nextPost) && await hasPendingNextPost(tx, connectionId)) throw Error('next_post');
      let folderId: string | undefined;
      if (drafts.length === 2) {
        const keyword = drafts[1].graph.trigger.keyword;
        const legacy = await tx.instagramAutomationRule.findFirst({ where: { connectionId, kind: 'DM', keyword }, select: { id: true } });
        const existing = await tx.flowAutomation.findMany({ where: { connectionId, archivedAt: null }, select: { draft: true, publishedVersion: { select: { graph: true } } } });
        if (legacy || existing.some(flow => [flow.draft, flow.publishedVersion?.graph].some(graph => validateFlowGraph(graph).graph?.trigger.keyword.toLowerCase() === keyword))) throw Error('code');
        if (await tx.flowFolder.count({ where: { connectionId } }) >= 50) throw Error('folder_limit');
        const folder = await tx.flowFolder.create({ data: { connectionId, name: `Campaña ${keyword.toUpperCase()}` } });
        folderId = folder.id;
      }
      let id: string | undefined;
      for (const draft of drafts) {
        const graph = draft.graph as Prisma.InputJsonValue;
        const created = await tx.flowAutomation.create({ data: { connectionId, folderId, title: draft.title, draft: graph } });
        id ??= created.id;
        if (operation === 'publish') {
          const version = await tx.flowVersion.create({ data: { automationId: created.id, number: 1, graph } });
          await tx.flowAutomation.update({ where: { id: created.id }, data: { enabled: true, publishedVersionId: version.id } });
        }
      }
      return { id, folderId };
    });
    revalidatePath('/portal/instagram');
    return { ok: true, ...result, message: operation === 'publish' ? 'Campaña publicada.' : 'Borrador guardado.' };
  } catch (error) {
    return { ok: false, message: error instanceof Error && error.message === 'code' ? 'Ese código ya existe. Generá otra frase de continuación.' : error instanceof Error && error.message === 'live_scopes' ? 'Actualizá la autorización de Instagram con permisos de mensajes y comentarios antes de publicar.' : error instanceof Error && error.message === 'next_post' ? 'Ya hay una automatización esperando la próxima publicación.' : 'No pudimos guardar la campaña. Revisá tus permisos y los límites de flujos y carpetas.' };
  }
}
