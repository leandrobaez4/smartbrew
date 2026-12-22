import { expect, it } from 'vitest';
import { applyFlowTag, matchesContactCondition } from './flow-engine-graph';
const condition = { id: 'a', type: 'condition' as const, yes: null, no: null };
it('evaluates a contact tag or exact configured field, missing value means no match', () => {
  const contact = { tags: ['lead'], fields: { interest: 'precio', constructor: 'no' } };
  expect(matchesContactCondition({ ...condition, source: 'tag', value: 'lead' }, contact)).toBe(true);
  expect(matchesContactCondition({ ...condition, source: 'tag', value: 'otra' }, contact)).toBe(false);
  expect(matchesContactCondition({ ...condition, source: 'field', field: 'interest', value: 'precio' }, contact)).toBe(true);
  expect(matchesContactCondition({ ...condition, source: 'field', field: 'missing', value: 'precio' }, contact)).toBe(false);
  expect(matchesContactCondition({ ...condition, source: 'field', field: 'interest', value: 'info' }, null)).toBe(false);
  expect(applyFlowTag(['lead', 'otra'], 'lead', 'remove')).toEqual(['otra']);
  expect(applyFlowTag(['lead'], 'lead')).toEqual(['lead']);
});
