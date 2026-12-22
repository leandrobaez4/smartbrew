import { ChevronDown, KeyRound, Terminal } from 'lucide-react';
import { portalDb } from '@/lib/portal';
import { requireFlowWorkspace } from '@/lib/flow-workspace';
import { card } from './automation-panel';
import { CreateApiKeyForm, RevokeApiKeyForm } from './api-key-forms';

const labels = { CONTACTS: 'Contactos', CATALOG: 'Catálogo', ANALYTICS: 'Métricas' };
const api = 'https://flow.smartbrew.tech/api/flow/v1';
const date = (value: Date) => value.toLocaleDateString('es-AR', { timeZone: 'UTC' });

export async function FlowApiKeysPanel() {
  const context = await requireFlowWorkspace();
  if (context.review || !['OWNER', 'ADMIN'].includes(context.role)) return null;
  const connection = await portalDb.instagramConnection.findUnique({ where: { memberId: context.ownerId }, select: { id: true, authorizedAt: true } });
  const now = new Date();
  const select = { id: true, name: true, authorizationAt: true, prefix: true, scopes: true, expiresAt: true, revokedAt: true, lastUsedAt: true, createdBy: { select: { email: true } } } as const;
  const active = { authorizationAt: connection?.authorizedAt, revokedAt: null, expiresAt: { gt: now } };
  const [currentKeys, history] = connection ? await Promise.all([
    portalDb.flowApiKey.findMany({ where: { connectionId: connection.id, ...active }, orderBy: { createdAt: 'desc' }, select }),
    portalDb.flowApiKey.findMany({ where: { connectionId: connection.id, OR: [{ authorizationAt: { not: connection.authorizedAt } }, { revokedAt: { not: null } }, { expiresAt: { lte: now } }] }, orderBy: { createdAt: 'desc' }, take: 30, select }),
  ]) : [[], []];
  const keys = [...currentKeys, ...history];
  return <details className={`${card} group lg:col-span-2`}><summary className="flex cursor-pointer list-none items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-indigo-400 focus-visible:outline-offset-4 [&::-webkit-details-marker]:hidden"><span className="shrink-0 rounded-xl bg-indigo-500/15 p-3 text-indigo-300"><KeyRound size={24}/></span><div className="min-w-0 flex-1"><h2 className="text-lg font-semibold">Conectar una aplicación por API</h2><p className="text-sm text-slate-400">Para sincronizar contactos, productos o métricas desde otras herramientas.</p></div>{currentKeys.length > 0 && <span className="hidden text-xs text-slate-400 sm:inline">{currentKeys.length} {currentKeys.length === 1 ? 'clave activa' : 'claves activas'}</span>}<ChevronDown className="size-5 shrink-0 text-slate-400 transition-transform group-open:rotate-180"/></summary>
    {connection ? <><CreateApiKeyForm key={`${context.workspaceId}:${connection.id}:${connection.authorizedAt.toISOString()}`} workspaceId={context.workspaceId} connectionId={connection.id} authorizationAt={connection.authorizedAt.toISOString()}/>
    <div className="space-y-2"><h3 className="text-sm font-semibold text-white">Claves del espacio</h3>{keys.length === 0 && <p className="text-sm text-slate-400">Todavía no hay claves API.</p>}{keys.map(key => { const status = key.revokedAt ? 'Revocada' : key.authorizationAt.getTime() !== connection.authorizedAt.getTime() ? 'Reautorización requerida' : key.expiresAt <= now ? 'Vencida' : 'Activa'; return <div key={key.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/8 bg-[#121420] p-3"><div className="min-w-0 space-y-1"><p className="break-words text-sm font-medium text-white">{key.name} <span className={`ml-1 rounded px-1.5 py-0.5 text-xs ${status === 'Activa' ? 'bg-emerald-500/10 text-emerald-300' : 'bg-white/5 text-slate-400'}`}>{status}</span></p><p className="font-mono text-xs text-slate-300">{key.prefix}…</p><p className="text-xs text-slate-400">{key.scopes.map(scope => labels[scope]).join(' · ')} · Vence {date(key.expiresAt)} · {key.lastUsedAt ? `Último uso ${date(key.lastUsedAt)}` : 'Sin uso'}</p><p className="break-all text-xs text-slate-500">Creada por {key.createdBy.email}</p></div>{!key.revokedAt && <RevokeApiKeyForm workspaceId={context.workspaceId} connectionId={connection.id} keyId={key.id}/>}</div>; })}</div></> : <p className="text-sm text-slate-400">Conectá una cuenta de Instagram para crear claves API.</p>}
    <details className="rounded-xl border border-white/10 bg-[#121420] p-4"><summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-white"><Terminal size={18}/>Documentación para desarrolladores</summary><div className="mt-4 space-y-3 text-sm text-slate-300"><p>Usá HTTPS y enviá la clave en el encabezado <code>Authorization: Bearer</code>. Cada clave tiene un límite de 60 solicitudes por minuto.</p><ul className="list-inside list-disc space-y-1 break-words"><li><code>GET /api/flow/v1/contacts?limit=50</code></li><li><code>GET /api/flow/v1/catalog?limit=50</code></li><li><code>GET /api/flow/v1/analytics?period=7</code> (7, 14 o 30 días)</li></ul><pre className="overflow-x-auto rounded-lg bg-black/20 p-3 text-xs text-indigo-200">{`curl -H "Authorization: Bearer TU_CLAVE" \\\n  '${api}/contacts?limit=50'`}</pre><p>Contactos y catálogo devuelven <code>items</code> y <code>nextCursor</code>. Para continuar, agregá <code>&amp;cursor=VALOR</code> hasta que sea <code>null</code>. Límite máximo 100.</p><p>Respuestas HTTP: 401 clave inválida, 403 permiso insuficiente, 429 límite alcanzado con <code>Retry-After</code>. Al revocar o reautorizar la conexión de Instagram, las claves existentes pierden acceso.</p></div></details>
  </details>;
}
