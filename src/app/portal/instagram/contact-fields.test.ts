import { expect, it } from 'vitest';
import { contactSegment, validContactFieldKey, visibleContactFields } from './contact-fields';

it('permits ordinary contact properties but never credentials or prototype keys', () => {
  for (const key of ['email', 'phone', 'interes', 'lead-status']) expect(validContactFieldKey(key)).toBe(true);
  for (const key of ['__proto__', 'constructor', 'access_token', 'ApiKey', 'credit_card', 'password', 'CVV', 'pin', 'contrasena', 'bad.key']) expect(validContactFieldKey(key)).toBe(false);
  expect(visibleContactFields({ interes: 'precio', api_key: 'private', email: 'a@example.test', constructor: 'bad' })).toEqual({ interes: 'precio', email: 'a@example.test' });
});

it('builds exact contact segmentation criteria without arbitrary paths', () => {
  expect(contactSegment('tag: cliente')).toEqual({ tags: { has: 'cliente' } });
  expect(contactSegment('campo:interes=precio')).toEqual({ fields: { path: ['interes'], equals: 'precio' } });
  expect(contactSegment('campo:__proto__=bad')).toBeNull();
  expect(contactSegment('campo:password=bad')).toBeNull();
  expect(contactSegment('campo:a.b=bad')).toBeNull();
});
