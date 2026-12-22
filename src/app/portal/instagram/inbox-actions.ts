'use server';

import { revalidatePath } from 'next/cache';
import { portalDb } from '@/lib/portal';
import { requireFlowWorkspace } from '@/lib/flow-workspace';
import { authorizedInboxContact, cancelPendingContactRuns, sendFlowInboxReply } from '@/lib/flow-inbox';
import { validContactFieldKey } from './contact-fields';

const value = (form: FormData, key: string) => typeof form.get(key) === 'string' ? String(form.get(key)).trim() : '';
const refresh = () => revalidatePath('/portal/instagram');
const unavailable = { message: 'La conversación no está disponible o tu acceso cambió.', ok: false };
export type InboxActionState = { message: string; ok: boolean };

export async function replyInbox(_state: InboxActionState, form: FormData): Promise<InboxActionState> {
  const context = await requireFlowWorkspace();
  try {
    const result = await sendFlowInboxReply(context, { connectionId: value(form, 'connectionId'), contactId: value(form, 'contactId'), requestId: value(form, 'requestId'), text: value(form, 'text') });
    refresh();
    if (result === 'SENT') return { message: 'Meta aceptó el mensaje.', ok: true };
    if (result === 'UNCERTAIN') return { message: 'No se pudo confirmar el envío. Verificá en Instagram antes de volver a escribir.', ok: false };
    if (result === 'FAILED') return { message: 'No se pudo enviar el mensaje.', ok: false };
    if (result === 'INVALID') return { message: 'Ingresá un mensaje de hasta 1000 bytes.', ok: false };
    return { message: 'No se pudo responder. Revisá la ventana de mensajería y los envíos en curso.', ok: false };
  } catch { return { message: 'No se pudo confirmar la operación. Revisá el historial antes de intentar un envío nuevo.', ok: false }; }
}

export async function updateInboxContact(_state: InboxActionState, form: FormData): Promise<InboxActionState> {
  const context = await requireFlowWorkspace();
  const connectionId = value(form, 'connectionId');
  const contactId = value(form, 'contactId');
  const action = value(form, 'action');
  try {
    const changed = await portalDb.$transaction(async tx => {
      const contact = await authorizedInboxContact(tx, context, connectionId, contactId);
      if (!contact) return false;
      if (action === 'save') {
        const displayName = value(form, 'displayName');
        const notes = value(form, 'notes');
        const tags = [...new Set(value(form, 'tags').split(',').map(tag => tag.trim()).filter(Boolean))];
        const email = value(form, 'email');
        const phone = value(form, 'phone');
        if (displayName.length > 100 || notes.length > 3000 || tags.length > 15 || tags.some(tag => tag.length > 50) || email.length > 254 || phone.length > 50) return false;
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return false;
        const fields = contact.fields && typeof contact.fields === 'object' && !Array.isArray(contact.fields) ? contact.fields : {};
        await tx.flowContact.update({ where: { id: contact.id }, data: { displayName: displayName || null, notes, tags, fields: { ...fields, email, phone } } });
      } else if (action === 'field-save' || action === 'field-delete') {
        const key = value(form, 'fieldKey');
        const fieldValue = value(form, 'fieldValue');
        if (!validContactFieldKey(key) || ['email', 'phone'].includes(key.toLowerCase()) || fieldValue.length > 1000) return false;
        const fields = contact.fields && typeof contact.fields === 'object' && !Array.isArray(contact.fields) ? { ...contact.fields } : {};
        if (action === 'field-delete') delete fields[key];
        else {
          if (!Object.hasOwn(fields, key) && Object.keys(fields).length >= 100) return false;
          fields[key] = fieldValue;
        }
        await tx.flowContact.update({ where: { id: contact.id }, data: { fields } });
      } else if (action === 'pause' || action === 'resume') {
        if (action === 'resume' && contact.automationOptedOut) return false;
        if (action === 'resume' && await tx.flowInboxMessage.findFirst({ where: { contactId: contact.id, direction: 'OUT', status: 'PROCESSING' }, select: { id: true } })) return false;
        if (action === 'pause') await cancelPendingContactRuns(tx, contact);
        await tx.flowContact.update({ where: { id: contact.id }, data: { automationPaused: action === 'pause' } });
      } else if (action === 'reminder') {
        const duration = value(form, 'duration');
        const minutes = Number(duration);
        if (!['0','30','60','240','1440','2880','10080'].includes(duration)) return false;
        await tx.flowContact.update({ where: { id: contact.id }, data: { reminderAt: minutes === 0 ? null : new Date(Date.now() + minutes * 60000) } });
      } else if (action === 'close' || action === 'open') {
        await tx.flowContact.update({ where: { id: contact.id }, data: { status: action === 'close' ? 'CLOSED' : 'OPEN', unread: false } });
      } else if (action === 'read' || action === 'unread') {
        await tx.flowContact.update({ where: { id: contact.id }, data: { unread: action === 'unread' } });
      } else if (action === 'assign') {
        const requested = value(form, 'assignee');
        if (requested && requested !== context.ownerId && !await tx.flowWorkspaceMembership.findFirst({ where: { workspaceId: context.workspaceId, memberId: requested, role: { in: ['ADMIN', 'AGENT'] }, member: { disabled: false } }, select: { memberId: true } })) return false;
        await tx.flowContact.update({ where: { id: contact.id }, data: { assignedMemberId: requested || null } });
      } else if (action === 'delete' && (context.isOwner || context.role === 'ADMIN') && value(form, 'confirm') === 'yes') {
        // Retain content-free deduplication tombstones to prevent replay sending.
        await tx.instagramAutomationEvent.updateMany({ where: { connectionId, senderId: contact.instagramScopedId, authorizationAt: contact.authorizationAt, kind: 'DM' }, data: { status: 'DELETED', senderId: null, mediaId: null, text: null, responseText: null, messageId: null, publicReplyStatus: null, errorCode: null } });
        await tx.flowRun.deleteMany({ where: { connectionId, participantId: contact.instagramScopedId, authorizationAt: contact.authorizationAt } });
        await tx.flowContact.delete({ where: { id: contact.id } });
      } else return false;
      return true;
    });
    refresh();
    return changed ? { message: 'Cambios guardados.', ok: true } : unavailable;
  } catch { return unavailable; }
}
