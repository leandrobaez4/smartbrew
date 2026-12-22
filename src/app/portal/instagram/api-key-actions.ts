'use server';

import { revalidatePath } from 'next/cache';
import type { FlowApiScope } from '@prisma/client';
import { portalDb } from '@/lib/portal';
import { authorizeFlowWorkspace, requireFlowWorkspace } from '@/lib/flow-workspace';
import { FLOW_API_MAX_KEYS, FLOW_API_SCOPES, issueFlowApiToken } from '@/lib/flow-api';

export type ApiKeyState = { message: string; success?: boolean; token?: string };
const managers = ['OWNER', 'ADMIN'] as const;

export async function createFlowApiKey(_state: ApiKeyState, form: FormData): Promise<ApiKeyState> {
  const context = await requireFlowWorkspace();
  const name = String(form.get('name') ?? '').trim();
  const connectionId = String(form.get('connectionId') ?? '');
  const authorizationAt = form.get('authorizationAt');
  const days = Number(form.get('days'));
  const scopes = [...new Set(form.getAll('scopes'))];
  if (context.review || !managers.some(role => role === context.role) || context.workspaceId !== form.get('workspaceId') || !name || name.length > 80 || !connectionId || connectionId.length > 128 || ![7, 30, 90].includes(days) || !scopes.length || scopes.some(scope => !FLOW_API_SCOPES.some(item => item === scope))) return { message: 'Revisá el espacio, el nombre, los permisos y la vigencia.' };

  const { token, tokenHash, prefix } = issueFlowApiToken();
  try {
    const stored = await portalDb.$transaction(async tx => {
      if (!await authorizeFlowWorkspace(tx, context, managers)) return false;
      const connection = await tx.instagramConnection.findFirst({ where: { id: connectionId, memberId: context.ownerId }, select: { authorizedAt: true } });
      if (!connection || connection.authorizedAt.toISOString() !== authorizationAt) return false;
      const now = new Date();
      if (await tx.flowApiKey.count({ where: { connectionId, authorizationAt: connection.authorizedAt, revokedAt: null, expiresAt: { gt: now } } }) >= FLOW_API_MAX_KEYS) return false;
      await tx.flowApiKey.create({ data: { connectionId, authorizationAt: connection.authorizedAt, createdById: context.actorId, name, tokenHash, prefix, scopes: scopes as FlowApiScope[], expiresAt: new Date(now.getTime() + days * 86400000), rateWindowStart: now } });
      return true;
    });
    if (!stored) return { message: 'No se pudo crear la clave. Actualizá el espacio y revisá el límite de diez claves activas.' };
  } catch { return { message: 'No se pudo guardar la clave.' }; }
  revalidatePath('/portal/instagram');
  return { message: 'Clave creada. Guardala ahora en tu herramienta; solo se muestra una vez.', success: true, token };
}

export async function revokeFlowApiKey(_state: ApiKeyState, form: FormData): Promise<ApiKeyState> {
  const context = await requireFlowWorkspace();
  const connectionId = String(form.get('connectionId') ?? '');
  const keyId = String(form.get('keyId') ?? '');
  if (context.review || !managers.some(role => role === context.role) || context.workspaceId !== form.get('workspaceId') || !connectionId || connectionId.length > 128 || !keyId || keyId.length > 128) return { message: 'Acción inválida.' };
  const revoked = await portalDb.$transaction(async tx => {
    if (!await authorizeFlowWorkspace(tx, context, managers)) return false;
    const result = await tx.flowApiKey.updateMany({ where: { id: keyId, connectionId, connection: { memberId: context.ownerId }, revokedAt: null }, data: { revokedAt: new Date() } });
    return result.count === 1;
  });
  if (!revoked) return { message: 'No pudimos revocar la clave.' };
  revalidatePath('/portal/instagram');
  return { message: 'Clave revocada.', success: true };
}
