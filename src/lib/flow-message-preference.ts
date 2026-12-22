import type { Prisma } from '@prisma/client';
import { cancelPendingContactRuns } from './flow-inbox';

const optOut = new Set(['stop', 'detener', 'baja', 'darse de baja', 'cancelar suscripcion', 'unsubscribe', 'opt out']);
const optIn = new Set(['start', 'comenzar', 'suscribirse', 'subscribe', 'opt in']);

export function automationPreference(text: string | null): 'out' | 'in' | null {
  if (!text) return null;
  const command = text.normalize('NFKD').replace(/\p{M}/gu, '').trim().toLowerCase().replace(/\s+/gu, ' ');
  if (optOut.has(command)) return 'out';
  if (optIn.has(command)) return 'in';
  return null;
}

/** Called only for a confirmed DM under the connection owner lock. */
export async function applyAutomationPreference(tx: Prisma.TransactionClient, contact: { id: string; connectionId: string; authorizationAt: Date; instagramScopedId: string }, preference: 'out' | 'in', occurredAt: Date) {
  const stopped = preference === 'out';
  const changed = await tx.flowContact.updateMany({ where: {
    id: contact.id,
    OR: [{ automationPreferenceAt: null }, { automationPreferenceAt: { lt: occurredAt } }, ...(stopped ? [{ automationPreferenceAt: occurredAt, automationOptedOut: false }] : [])],
  }, data: { automationOptedOut: stopped, automationPreferenceAt: occurredAt } });
  if (!changed.count || !stopped) return;
  await cancelPendingContactRuns(tx, contact);
  await tx.instagramAutomationEvent.updateMany({ where: { connectionId: contact.connectionId, authorizationAt: contact.authorizationAt, kind: 'DM', senderId: contact.instagramScopedId, status: 'QUEUED' }, data: { status: 'RECEIVED', errorCode: 'contact_opted_out' } });
}
