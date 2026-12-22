import { describe, expect, it, vi } from 'vitest';
import type OpenAI from 'openai';
import { selectFlowChoice } from './flow-ai';

function client(index: number) {
  const create = vi.fn().mockResolvedValue({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ index }) } }] });
  return { api: { chat: { completions: { create } } } as unknown as OpenAI, create };
}

describe('AI intent selection', () => {
  it('selects only a supplied choice and redacts direct contact information', async () => {
    const { api, create } = client(1);
    expect(await selectFlowChoice('Hola, quería conocer el precio, correo ana@example.com', ['info', 'precio'], api)).toBe(1);
    expect(JSON.stringify(create.mock.calls)).not.toContain('ana@example.com');
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ store: false }));
  });
  it.each([-1, 2, 999])('rejects unknown or ambiguous selection %s', async index => {
    const { api } = client(index);
    expect(await selectFlowChoice('consulta', ['info', 'precio'], api)).toBeNull();
  });
  it('fails closed if the provider errors', async () => {
    const { api, create } = client(0);
    create.mockRejectedValue(new Error('timeout'));
    expect(await selectFlowChoice('consulta', ['info'], api)).toBeNull();
  });
});
