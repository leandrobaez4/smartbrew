'use server';

import { requireAdmin } from '@/lib/portal';
import { parseInstagramAutomationEvents } from '@/lib/instagram-automation-events';

/**
 * Simula la llegada de un comentario de un usuario en un posteo de Instagram
 */
export async function simulateInstagramCommentAction() {
  await requireAdmin();
  const events = parseInstagramAutomationEvents({ object: 'instagram', entry: [{
    id: '100', time: Date.now(), changes: [{ field: 'comments', value: { id: '300', text: 'INFO', from: { id: '200' }, media: { id: '400' } } }],
  }] });
  return { success: events.length === 1, message: events.length === 1 ? 'Comentario de prueba validado localmente. No se realizó ningún envío.' : 'La estructura del comentario no fue válida.' };
}

/**
 * Simula la llegada de un mensaje directo (DM) enviado a @smartbrew
 */
export async function simulateInstagramDmAction() {
  await requireAdmin();
  const events = parseInstagramAutomationEvents({ object: 'instagram', entry: [{ id: '100', messaging: [{
    sender: { id: '200' }, recipient: { id: '100' }, timestamp: Date.now(), message: { mid: 'test_message', text: 'INFO' },
  }] }] });
  return { success: events.length === 1, message: events.length === 1 ? 'DM de prueba validado localmente. No se realizó ningún envío.' : 'La estructura del DM no fue válida.' };
}
