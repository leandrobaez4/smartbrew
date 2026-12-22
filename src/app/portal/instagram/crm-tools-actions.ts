'use server';
import { revalidatePath } from 'next/cache';
import { portalDb } from '@/lib/portal';
import { requireFlowWorkspace } from '@/lib/flow-workspace';
import { bulkUpdateContacts, mutateContactSegment, mutateReplySnippet } from '@/lib/flow-crm-tools';
import type { InboxActionState } from './inbox-actions';

function value(form: FormData, key: string) { const data = form.get(key); return typeof data === 'string' ? data.trim() : ''; }
function scope(form: FormData) { return { workspaceId: value(form, 'workspaceId'), connectionId: value(form, 'connectionId'), authorizationAt: value(form, 'authorizationAt') }; }
const unavailable = { message: 'No se guardaron los cambios. Revisá los datos y tu acceso al espacio.', ok: false };
export async function bulkContacts(_state: InboxActionState, form: FormData): Promise<InboxActionState> {
  const context = await requireFlowWorkspace();
  if (value(form, 'confirm') !== 'yes') return unavailable;
  try {
    const ids = form.getAll('contactId');
    if (ids.some(id => typeof id !== 'string')) return unavailable;
    const count = await portalDb.$transaction(tx => bulkUpdateContacts(tx, context, scope(form), { ids: ids as string[], operation: value(form, 'operation'), tag: value(form, 'tag'), assignee: value(form, 'assignee') }));
    if (count === null) return unavailable;
    revalidatePath('/portal/instagram');
    return { message: `${count} contactos actualizados.`, ok: true };
  } catch { return unavailable; }
}
export async function saveSegment(_state: InboxActionState, form: FormData): Promise<InboxActionState> {
  const context = await requireFlowWorkspace();
  try {
    const operation = value(form, 'operation');
    const raw = value(form, 'conditions');
    if (raw.length > 15000) return unavailable;
    const conditions = operation === 'delete' ? null : JSON.parse(raw);
    const changed = await portalDb.$transaction(tx => mutateContactSegment(tx, context, scope(form), { id: value(form, 'id'), operation, name: value(form, 'name'), conditions }));
    if (!changed) return unavailable;
    revalidatePath('/portal/instagram');
    return { message: operation === 'delete' ? 'Segmento eliminado.' : 'Segmento guardado.', ok: true };
  } catch { return { message: 'No pudimos guardar el segmento. Verificá que el nombre sea único y los filtros válidos.', ok: false }; }
}
export async function saveSnippet(_state: InboxActionState, form: FormData): Promise<InboxActionState> {
  const context = await requireFlowWorkspace();
  try {
    const operation = value(form, 'operation');
    const changed = await portalDb.$transaction(tx => mutateReplySnippet(tx, context, scope(form), { id: value(form, 'id'), operation, title: value(form, 'title'), text: value(form, 'text') }));
    if (!changed) return unavailable;
    revalidatePath('/portal/instagram');
    return { message: operation === 'delete' ? 'Respuesta rápida eliminada.' : 'Respuesta rápida guardada.', ok: true };
  } catch { return { message: 'No pudimos guardar. Verificá que el título sea único y el texto válido.', ok: false }; }
}
