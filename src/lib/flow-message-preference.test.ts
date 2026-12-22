import { expect, it } from 'vitest';
import { automationPreference } from './flow-message-preference';

it('recognizes only explicit DM commands, case and accents insensitive', () => {
  for (const command of ['STOP', 'detener', ' BAJA ', 'cancelar suscripción', 'darse de baja', 'unsubscribe', 'opt out']) expect(automationPreference(command)).toBe('out');
  for (const command of ['START', 'comenzar', 'suscribirse', 'SUBSCRIBE', 'opt in']) expect(automationPreference(command)).toBe('in');
  for (const ordinary of ['quiere dar de baja?', 'stop por favor', 'baja de precio', 'stopp', 'quiero comenzar a comprar', null]) expect(automationPreference(ordinary)).toBeNull();
});
