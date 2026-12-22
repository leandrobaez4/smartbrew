import { z } from 'zod';
import { validInstagramButtonMessage, validInstagramButtonTitle, validInstagramButtonUrl } from './instagram-message-buttons';
import { validContactFieldKey } from './flow-contact-fields';

const ref = z.string().regex(/^[a-zA-Z0-9_-]{1,60}$/);
const next = ref.nullable();
const text = z.string().trim().min(1).max(900);
const field = z.string().trim().refine(validContactFieldKey);
const base = z.object({ id: ref });
const urlButton = z.object({ title: z.string().trim().refine(validInstagramButtonTitle), url: z.string().trim().refine(validInstagramButtonUrl), trackClicks: z.boolean().optional() });
const nodeSchema = z.discriminatedUnion('type', [
  base.extend({ type: z.literal('message'), text, next, quickReplies: z.array(z.string().trim().min(1).max(20)).max(4).optional(), urlButtons: z.array(urlButton).max(3).optional() }),
  base.extend({ type: z.literal('wait'), field: field.optional(), next }),
  base.extend({ type: z.literal('condition'), value: text.max(80), source: z.enum(['message', 'tag', 'field']).optional(), field: field.optional(), yes: next, no: next }),
  base.extend({ type: z.literal('randomizer'), paths: z.array(z.object({ weight: z.number().int().min(1).max(100), next })).min(2).max(5), sticky: z.boolean().optional() }),
  base.extend({ type: z.literal('delay'), minutes: z.number().int().min(1).max(720), next }),
  base.extend({ type: z.literal('tag'), tag: text.max(40), operation: z.enum(['add', 'remove']).optional(), next }),
  base.extend({ type: z.literal('handoff') }),
  base.extend({ type: z.literal('close') }),
  base.extend({ type: z.literal('ai'), next, fallback: next.optional() }),
  base.extend({ type: z.literal('product'), next }),
]);

const graphSchema = z.object({
  trigger: z.object({ kind: z.enum(['DM', 'COMMENT', 'LIVE_COMMENT']), mode: z.enum(['exact', 'smart', 'contains', 'word', 'starts', 'intent', 'any', 'emoji']), keyword: z.string().trim().max(80), mediaId: z.string().regex(/^\d{1,32}$/).nullable(), storyReply: z.boolean().optional(), nextPost: z.boolean().optional(), publicReply: z.string().trim().max(900).nullable() }),
  start: ref,
  nodes: z.array(nodeSchema).min(1).max(20),
  layout: z.record(ref, z.object({ x: z.number().int().min(12).max(6000), y: z.number().int().min(12).max(6000) })).optional(),
});

export type FlowGraph = z.infer<typeof graphSchema>;
export type FlowNode = FlowGraph['nodes'][number];

export function flowNodeTargets(node: FlowNode): Array<string | null> {
  if (node.type === 'condition') return [node.yes, node.no];
  if (node.type === 'randomizer') return node.paths.map(path => path.next);
  if (node.type === 'ai') return [node.next, ...(node.fallback ? [node.fallback] : [])];
  if (node.type === 'handoff' || node.type === 'close') return [];
  return [node.next];
}

export function validateFlowGraph(data: unknown): { graph: FlowGraph; error?: never } | { graph?: never; error: string } {
  const parsed = graphSchema.safeParse(data);
  if (!parsed.success) return { error: 'Revisá los campos del disparador y de cada paso.' };
  const graph = parsed.data;
  if (graph.nodes.some(node => node.type === 'message' && node.text.includes('[AGREGÁ TU ENLACE]'))) return { error: 'Reemplazá [AGREGÁ TU ENLACE] por tu enlace antes de guardar o publicar.' };
  const { trigger } = graph;
  if (!['any', 'emoji'].includes(trigger.mode) && !trigger.keyword) return { error: 'Ingresá una palabra o intención para el disparador.' };
  if ((trigger.mode === 'smart' || (trigger.storyReply && !['any', 'emoji', 'intent'].includes(trigger.mode))) && !trigger.keyword.split(',').some(term => term.trim())) return { error: 'Ingresá al menos una palabra o frase.' };
  if (trigger.kind === 'DM' && (trigger.publicReply || (trigger.mediaId && !trigger.storyReply))) return { error: 'Una respuesta pública requiere comentario. El ID de historia requiere activar el disparador de historias.' };
  if (trigger.mode === 'emoji' && !trigger.storyReply) return { error: 'Las reacciones con emoji requieren un disparador de historias.' };
  if (trigger.kind !== 'DM' && trigger.storyReply) return { error: 'La respuesta a historias requiere mensajes directos.' };
  if (trigger.nextPost && (trigger.kind !== 'COMMENT' || trigger.mediaId)) return { error: 'Próxima publicación requiere un disparador de comentario sin publicación específica.' };
  if (trigger.kind !== 'DM' && trigger.mode === 'intent') return { error: 'La intención con IA está disponible para mensajes directos.' };
  if (trigger.kind === 'LIVE_COMMENT' && trigger.publicReply) return { error: 'Los comentarios de un vivo solo permiten una respuesta privada inicial.' };
  if (trigger.publicReply && new TextEncoder().encode(trigger.publicReply).length > 1000) return { error: 'Respuesta pública demasiado larga.' };
  const nodes = new Map(graph.nodes.map(node => [node.id, node]));
  if (nodes.size !== graph.nodes.length || !nodes.has(graph.start)) return { error: 'El flujo necesita pasos únicos y un inicio válido.' };
  if (graph.layout && Object.keys(graph.layout).some(id => !nodes.has(id))) return { error: 'El diseño contiene un paso que ya no existe.' };
  if (!['message', 'ai', 'product'].includes(nodes.get(graph.start)!.type)) return { error: 'El primer paso debe enviar una respuesta.' };
  // A private reply to a comment does not establish the sender's DM identity or
  // open the messaging window. A separate DM automation can receive the reply.
  if (trigger.kind === 'COMMENT' && (graph.nodes.length !== 1 || !['message', 'product'].includes(nodes.get(graph.start)!.type))) return { error: 'Un comentario permite una única respuesta privada. Creá otro flujo de DM para continuar cuando la persona responda.' };
  if (trigger.kind === 'LIVE_COMMENT') {
    const first = nodes.get(graph.start);
    if (graph.nodes.length !== 1 || first?.type !== 'message' || first.next !== null || first.quickReplies?.length || first.urlButtons?.length) return { error: 'Un comentario en vivo requiere una única respuesta privada de texto durante la transmisión.' };
  }
  const visited = new Set<string>();
  const visiting = new Set<string>();
  let invalid = false;
  function visit(id: string | null) {
    if (!id) return;
    if (visiting.has(id) || !nodes.has(id)) { invalid = true; return; }
    if (visited.has(id)) return;
    visiting.add(id);
    const node = nodes.get(id)!;
    if (node.type === 'message' && new TextEncoder().encode(`Respuesta automática: ${node.text}`).length > 1000) invalid = true;
    if ((node.type === 'wait' || node.type === 'delay') && !node.next) invalid = true;
    if (node.type === 'condition' && ((node.source === 'field' && !node.field) || (node.source === 'tag' && node.value.length > 40))) invalid = true;
    if (node.type === 'randomizer' && (node.paths.reduce((sum, path) => sum + path.weight, 0) !== 100 || new Set(node.paths.map(path => path.next)).size !== node.paths.length)) invalid = true;
    if (node.type === 'product' && trigger.kind !== 'COMMENT') invalid = true;
    if (node.type === 'message' && node.urlButtons?.length && (trigger.kind !== 'DM' || node.quickReplies?.length || !validInstagramButtonMessage(`Respuesta automática: ${node.text}`, node.urlButtons))) invalid = true;
    if (node.type === 'message' && node.quickReplies?.length && (trigger.kind !== 'DM' || !node.next || nodes.get(node.next)?.type !== 'wait' || new Set(node.quickReplies.map(value => value.toLocaleLowerCase())).size !== node.quickReplies.length)) invalid = true;
    for (const target of flowNodeTargets(node)) visit(target);
    visiting.delete(id);
    visited.add(id);
  }
  visit(graph.start);
  if (invalid || visited.size !== nodes.size) return { error: 'Revisá que todos los pasos estén conectados, sin ciclos y con mensajes válidos.' };
  return { graph };
}

/** A sample in [0,1) selects the configured cumulative percentage. */
export function pickFlowPath(node: Extract<FlowNode, { type: 'randomizer' }>, sample: number) {
  let remaining = Math.max(0, Math.min(0.999999999, sample)) * 100;
  for (const [index, path] of node.paths.entries()) {
    remaining -= path.weight;
    if (remaining < 0) return { index, next: path.next };
  }
  return { index: node.paths.length - 1, next: node.paths.at(-1)?.next ?? null };
}

export function matchesContactCondition(node: Extract<FlowNode, { type: 'condition' }>, contact: { tags: readonly string[]; fields: unknown } | null) {
  if (!contact) return false;
  if (node.source === 'tag') return contact.tags.includes(node.value);
  if (node.source === 'field' && node.field && contact.fields && typeof contact.fields === 'object' && !Array.isArray(contact.fields) && Object.hasOwn(contact.fields, node.field)) {
    const value = (contact.fields as Record<string, unknown>)[node.field];
    return typeof value === 'string' && value === node.value;
  }
  return false;
}

export function applyFlowTag(tags: readonly string[], tag: string, operation: 'add' | 'remove' = 'add') {
  if (operation === 'remove') return tags.filter(value => value !== tag);
  return [...new Set([...tags, tag])].slice(0, 100);
}

export function newFlowGraph(kind: FlowGraph['trigger']['kind'] = 'DM'): FlowGraph {
  return {
    trigger: { kind, mode: 'smart', keyword: 'info', mediaId: null, publicReply: null },
    start: 'welcome',
    nodes: [{ id: 'welcome', type: 'message', text: '¡Hola! Gracias por tu interés. ¿En qué podemos ayudarte?', next: null }],
  };
}

export const flowTemplates = [
  { title: 'Comentario a DM', graph: { ...newFlowGraph('COMMENT'), nodes: [{ id: 'welcome', type: 'message', text: '¡Gracias por tu interés! Escribinos por acá para recibir más información.', next: null }] } as FlowGraph },
  { title: 'Consulta comercial', graph: { ...newFlowGraph(), nodes: [
    { id: 'welcome', type: 'message', text: '¡Hola! ¿Buscás precio o querés hablar con alguien? Escribí PRECIO o ASESOR.', quickReplies: ['PRECIO', 'ASESOR'], next: 'answer' },
    { id: 'answer', type: 'wait', next: 'decision' },
    { id: 'decision', type: 'condition', value: 'precio', yes: 'price', no: 'human' },
    { id: 'price', type: 'message', text: '¡Perfecto! Te compartimos la información disponible. Escribinos si necesitás más ayuda.', next: null },
    { id: 'human', type: 'handoff' },
  ] } as FlowGraph },
  { title: 'Captura de interés', graph: { ...newFlowGraph(), trigger: { ...newFlowGraph().trigger, keyword: 'asesoría' }, nodes: [
    { id: 'welcome', type: 'message', text: '¡Hola! Contanos qué necesitás y te ayudamos.', next: 'answer' },
    { id: 'answer', type: 'wait', field: 'interes', next: 'tag' },
    { id: 'tag', type: 'tag', tag: 'interesado', next: 'human' },
    { id: 'human', type: 'handoff' },
  ] } as FlowGraph },
] as const;
