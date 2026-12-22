import OpenAI from 'openai';
import { z } from 'zod';
import { newFlowGraph, validateFlowGraph, type FlowGraph, type FlowNode } from './flow-engine-graph';

export const draftGoals = ['link', 'qualify', 'email', 'faq', 'handoff'] as const;
export type DraftGoal = typeof draftGoals[number];
export type DraftOrigin = 'dm' | 'story' | 'comment';
const contentSchema = z.object({
  title: z.string().trim().min(1).max(100),
  keyword: z.string().trim().min(1).max(80),
  greeting: z.string().trim().min(1).max(600),
  answer: z.string().trim().min(1).max(600),
  handoff: z.string().trim().min(1).max(600),
}).strict();
const suggestionSchema = {
  type: 'object', additionalProperties: false,
  properties: Object.fromEntries(['title', 'keyword', 'greeting', 'answer', 'handoff'].map(key => [key, { type: 'string' }])),
  required: ['title', 'keyword', 'greeting', 'answer', 'handoff'],
};

const instruction = 'Ayudás a un negocio a preparar textos de un flujo de Instagram. Escribí en español natural. Usá exclusivamente lo que el negocio explica; nunca inventes precios, disponibilidad, plazos, promociones ni enlaces. Evitá prometer acciones que no se hayan especificado. La salida se revisará y editará antes de publicar. Sugerí un título, una palabra o frase de activación corta, un saludo, un mensaje principal y un mensaje de derivación humana. Cada mensaje debe caber en 600 caracteres, sin incluir datos personales, ni enlaces inventados.';

export function buildSuggestedFlow(origin: DraftOrigin, goal: DraftGoal, content: unknown, destination?: string): { title: string; graph: FlowGraph } | null {
  const parsed = contentSchema.safeParse(content);
  if (!parsed.success || (origin === 'comment' && goal !== 'link' && goal !== 'handoff')) return null;
  const copy = parsed.data;
  const kind = origin === 'comment' ? 'COMMENT' : 'DM';
  const trigger = { ...newFlowGraph(kind).trigger, keyword: copy.keyword, storyReply: origin === 'story', ...(goal === 'faq' && origin !== 'comment' ? { mode: 'intent' as const } : {}) };
  const message = (id: string, text: string, next: string | null = null): Extract<FlowNode, { type: 'message' }> => ({ id, type: 'message', text, next });
  const handoff: FlowNode = { id: 'human', type: 'handoff' };
  let start = 'welcome';
  let nodes: FlowNode[];
  if (goal === 'link') {
    if (!destination || !/^https:\/\//.test(destination)) return null;
    nodes = kind === 'COMMENT' ? [message('welcome', `${copy.answer}\n${destination}`)] : [{ id: 'welcome', type: 'message', text: copy.answer, urlButtons: [{ title: 'Ver más', url: destination }], next: null }];
  } else if (goal === 'qualify') {
    nodes = [{ ...message('welcome', copy.greeting, 'capture'), type: 'message', text: `${copy.greeting}\nContanos qué estás buscando.` }, { id: 'capture', type: 'wait', field: 'interes', next: 'tag' }, { id: 'tag', type: 'tag', tag: 'interesado', next: 'thanks' }, message('thanks', copy.handoff, 'human'), handoff];
  } else if (goal === 'email') {
    nodes = [{ id: 'welcome', type: 'message', text: `${copy.greeting}\n¿Querés compartir tu correo para recibir información sobre esta consulta?`, quickReplies: ['Sí', 'No'], next: 'consent' }, { id: 'consent', type: 'wait', next: 'choice' }, { id: 'choice', type: 'condition', value: 'sí', yes: 'ask', no: 'decline' }, message('ask', 'Escribí tu dirección de correo electrónico.', 'capture'), { id: 'capture', type: 'wait', field: 'email', next: 'tag' }, { id: 'tag', type: 'tag', tag: 'email-capturado', next: 'thanks' }, message('thanks', 'Gracias por compartir tu correo. Registramos tu consulta.', 'human'), message('decline', '¡De acuerdo! Podés continuar por acá.'), handoff];
  } else if (goal === 'faq') {
    start = 'answer';
    nodes = [{ id: 'answer', type: 'ai', next: null, fallback: 'fallback' }, message('fallback', copy.handoff, 'human'), handoff];
  } else {
    nodes = kind === 'COMMENT' ? [message('welcome', copy.handoff)] : [message('welcome', copy.handoff, 'human'), handoff];
  }
  const result = validateFlowGraph({ trigger, start, nodes });
  return result.graph ? { title: copy.title, graph: result.graph } : null;
}

export async function suggestFlow(description: string, origin: DraftOrigin, goal: DraftGoal, destination?: string, client?: OpenAI) {
  if (!description.trim() || description.length > 1200 || (!client && !process.env.OPENAI_API_KEY)) return null;
  try {
    const response = await (client ?? new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 15_000, maxRetries: 0 })).chat.completions.create({
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini', store: false, max_completion_tokens: 1200,
      messages: [{ role: 'system', content: instruction }, { role: 'user', content: JSON.stringify({ negocio: description, origen: origin, objetivo: goal }) }],
      response_format: { type: 'json_schema', json_schema: { name: 'flow_draft', strict: true, schema: suggestionSchema } },
    });
    const choice = response.choices[0];
    if (choice?.finish_reason !== 'stop' || !choice.message.content) return null;
    return buildSuggestedFlow(origin, goal, JSON.parse(choice.message.content), destination);
  } catch { return null; }
}
