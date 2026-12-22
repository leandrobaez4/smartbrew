import { portalSession, portalDb } from '@/lib/portal';
import { getFlowWorkspaceContext, authorizeFlowWorkspace, FLOW_WORKSPACE_MANAGERS } from '@/lib/flow-workspace';
import { hasInstagramBasicScope } from '@/lib/instagram-login';
import { openToken } from '@/lib/portal-crypto';
import { FlowMediaUnavailable, listFlowMedia } from '@/lib/flow-media';

export const dynamic = 'force-dynamic';
function json(data: unknown, status = 200) { return Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } }); }
export async function GET(request: Request) {
  const session = await portalSession();
  if (!session) return json({ error: 'Iniciá sesión en Flow.' }, 401);
  const context = await getFlowWorkspaceContext(session);
  if (!context || context.review || !context.canManage) return json({ error: 'Tu rol no permite consultar publicaciones.' }, 403);
  const kind = new URL(request.url).searchParams.get('kind');
  if (kind !== 'posts' && kind !== 'stories') return json({ error: 'Tipo de contenido inválido.' }, 400);
  try {
    const connection = await portalDb.$transaction(async tx => {
      if (!await authorizeFlowWorkspace(tx, context, FLOW_WORKSPACE_MANAGERS)) return null;
      return tx.instagramConnection.findUnique({ where: { memberId: context.ownerId }, select: { instagramId: true, encryptedToken: true, memberId: true, expiresAt: true, grantedScopes: true, loginType: true } });
    });
    if (!connection || connection.expiresAt <= new Date() || !hasInstagramBasicScope(connection.grantedScopes, connection.loginType)) return json({ error: 'Conectá o reautorizá Instagram para consultar contenido.' }, 403);
    const items = await listFlowMedia(openToken(connection.encryptedToken, connection.memberId), connection.instagramId, kind, connection.loginType);
    return json({ items });
  } catch (error) {
    if (error instanceof FlowMediaUnavailable && error.status === 403) return json({ error: 'Instagram no habilitó la consulta de ese contenido para la cuenta conectada.' }, 403);
    if (error instanceof FlowMediaUnavailable && error.status === 429) return json({ error: 'Instagram está limitando las consultas. Intentá más tarde.' }, 429);
    return json({ error: 'No pudimos consultar Instagram en este momento. Podés ingresar el ID manualmente.' }, 503);
  }
}
