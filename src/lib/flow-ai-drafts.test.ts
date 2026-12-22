import { expect, it, vi } from 'vitest';
import type OpenAI from 'openai';
import { buildSuggestedFlow, draftGoals, suggestFlow } from './flow-ai-drafts';
import { validateFlowGraph } from './flow-engine-graph';

const copy = { title: 'Consultas', keyword: 'info', greeting: '¡Hola!', answer: 'Mirá nuestros productos.', handoff: 'Un integrante del equipo te va a ayudar.' };
it('generates valid editable drafts from supported recipes; the AI cannot choose a recipient or destination', () => {
  for (const goal of draftGoals) {
    const draft = buildSuggestedFlow('dm', goal, copy, 'https://example.test/catalog');
    expect(draft, goal).not.toBeNull();
    expect(validateFlowGraph(draft?.graph).error).toBeUndefined();
  }
  expect(buildSuggestedFlow('comment', 'email', copy)).toBeNull();
  expect(buildSuggestedFlow('story', 'link', copy, 'javascript:alert(1)')).toBeNull();
  expect(buildSuggestedFlow('dm', 'link', { ...copy, url: 'https://unapproved.test' }, 'https://example.test')).toBeNull();
});
it('calls structured output without storing prompts and rejects incomplete provider responses', async () => {
  const create = vi.fn().mockResolvedValue({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(copy) } }] });
  const client = { chat: { completions: { create } } } as unknown as OpenAI;
  expect((await suggestFlow('Tienda de café', 'story', 'qualify', undefined, client))?.graph.trigger.storyReply).toBe(true);
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ store: false, response_format: expect.objectContaining({ type: 'json_schema' }) }));
  create.mockResolvedValue({ choices: [{ finish_reason: 'length', message: { content: JSON.stringify(copy) } }] });
  expect(await suggestFlow('Tienda', 'dm', 'qualify', undefined, client)).toBeNull();
});
