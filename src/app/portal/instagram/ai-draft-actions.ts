'use server';

import { portalDb } from '@/lib/portal';
import { authorizeFlowWorkspace, FLOW_WORKSPACE_MANAGERS, requireFlowWorkspace } from '@/lib/flow-workspace';
import { draftGoals, suggestFlow, type DraftGoal, type DraftOrigin } from '@/lib/flow-ai-drafts';
import { validInstagramButtonUrl } from '@/lib/instagram-message-buttons';

export async function createSuggestedFlow(form: FormData) {
  const context = await requireFlowWorkspace();
  const connectionId = String(form.get('connectionId') ?? '');
  const description = String(form.get('description') ?? '').trim();
  const origin = String(form.get('origin') ?? '');
  const goal = String(form.get('goal') ?? '');
  const destination = String(form.get('destination') ?? '').trim();
  if (!context.canManage || context.review || context.workspaceId !== form.get('workspaceId')) return { message: 'El espacio o permiso cambió.' };
  if (!description || description.length > 1200 || !['dm', 'story', 'comment'].includes(origin) || !draftGoals.includes(goal as DraftGoal) || (origin === 'comment' && !['link', 'handoff'].includes(goal)) || (goal === 'link' && !validInstagramButtonUrl(destination))) return { message: 'Revisá el objetivo, la descripción, el canal y la URL del enlace, si corresponde.' };
  const isEnabled = async () => portalDb.$transaction(async tx => {
    if (!await authorizeFlowWorkspace(tx, context, FLOW_WORKSPACE_MANAGERS)) return false;
    const connection = await tx.instagramConnection.findFirst({ where: { id: connectionId, memberId: context.ownerId }, select: { flowAiSettings: { select: { enabled: true } } } });
    return connection?.flowAiSettings?.enabled === true;
  });
  if (!process.env.OPENAI_API_KEY || !await isEnabled()) return { message: 'Activá primero la IA de este negocio.' };
  const suggestion = await suggestFlow(description, origin as DraftOrigin, goal as DraftGoal, destination);
  if (!suggestion || !await isEnabled()) return { message: 'No se pudo generar un borrador válido. Probá con una descripción más concreta.' };
  return { message: 'Borrador generado. Revisá cada paso y personalizalo antes de publicar.', suggestion };
}
