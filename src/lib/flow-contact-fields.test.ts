import { expect, it } from 'vitest';
import { captureContactField, validContactFieldKey } from './flow-contact-fields';

it('normalizes and validates captured email and phone fields', () => {
  expect(captureContactField('Email', 'persona@example.test')).toEqual({ key: 'email', value: 'persona@example.test' });
  expect(captureContactField('phone', '+54 (11) 1234-5678')).toEqual({ key: 'phone', value: '+54 (11) 1234-5678' });
  expect(captureContactField('email', 'precio')).toBeNull();
  expect(captureContactField('Phone', 'teléfono 123')).toBeNull();
  expect(captureContactField('phone', '123456')).toBeNull();
  expect(captureContactField('phone', '+1+2345678')).toBeNull();
  expect(captureContactField('interes', 'tengo una consulta')).toEqual({ key: 'interes', value: 'tengo una consulta' });
});
it('uses the same restriction for contact fields and capture fields', () => {
  expect(validContactFieldKey('api_key')).toBe(false);
  expect(captureContactField('api_key', 'secret')).toBeNull();
  expect(captureContactField('__proto__', 'foo')).toBeNull();
});
