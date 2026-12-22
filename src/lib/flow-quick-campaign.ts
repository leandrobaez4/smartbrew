import { z } from 'zod';
import { newFlowGraph, validateFlowGraph, type FlowGraph, type FlowNode } from './flow-engine-graph';
import { validInstagramButtonTitle, validInstagramButtonUrl } from './instagram-message-buttons';

const reply = z.string().trim().min(1).max(900);
export const quickCampaignSchema = z.object({
  template: z.enum(['story-links', 'comment-links', 'default-dm', 'live-reply']),
  title: z.string().trim().min(1).max(100),
  mediaId: z.string().regex(/^\d{1,32}$/).nullable(),
  nextPost: z.boolean().optional(),
  matching: z.enum(['any', 'smart', 'emoji']),
  keyword: z.string().trim().max(80),
  text: reply,
  publicReply: z.string().trim().max(900),
  links: z.array(z.object({ title: z.string().trim().refine(validInstagramButtonTitle), url: z.string().trim().refine(validInstagramButtonUrl), trackClicks: z.boolean().optional() })).max(3),
  opening: z.object({ text: reply, code: z.string().regex(/^QUIERO-[A-F0-9]{8}$/) }).nullable(),
  capture: z.object({ prompt: reply }).nullable(),
  followUp: z.object({ minutes: z.number().int().min(1).max(720), text: reply }).nullable(),
}).strict();
export type QuickCampaign = z.infer<typeof quickCampaignSchema>;
export type QuickCampaignDraft = { title: string; graph: FlowGraph };

function responseNodes(config: QuickCampaign): { start: string; nodes: FlowNode[] } {
  const next = config.followUp ? 'delay' : null;
  const nodes: FlowNode[] = [{ id: 'response', type: 'message', text: config.text, ...(config.links.length ? { urlButtons: config.links } : {}), next }];
  if (config.followUp) nodes.push({ id: 'delay', type: 'delay', minutes: config.followUp.minutes, next: 'reminder' }, { id: 'reminder', type: 'message', text: config.followUp.text, next: null });
  if (!config.capture) return { start: 'response', nodes };
  return { start: 'offer-email', nodes: [
    { id: 'offer-email', type: 'message', text: config.capture.prompt, quickReplies: ['Sí', 'No'], next: 'consent' },
    { id: 'consent', type: 'wait', next: 'choice' },
    { id: 'choice', type: 'condition', value: 'sí', yes: 'ask-email', no: 'response' },
    { id: 'ask-email', type: 'message', text: 'Escribí tu dirección de correo electrónico.', next: 'save-email' },
    { id: 'save-email', type: 'wait', field: 'email', next: 'email-tag' },
    { id: 'email-tag', type: 'tag', tag: 'email-capturado', next: 'response' },
    ...nodes,
  ] };
}

export function buildQuickCampaign(input: unknown): { drafts: QuickCampaignDraft[]; error?: never } | { drafts?: never; error: string } {
  const parsed = quickCampaignSchema.safeParse(input);
  if (!parsed.success) return { error: 'Completá todos los datos y revisá los enlaces HTTPS.' };
  const config = parsed.data;
  const comment = config.template === 'comment-links';
  const story = config.template === 'story-links';
  const live = config.template === 'live-reply';
  if (live && (config.mediaId || config.publicReply || config.opening || config.capture || config.followUp || config.links.some(link => link.trackClicks))) {
    return { error: 'Los vivos permiten un único mensaje privado con enlaces en el texto mientras la transmisión sigue activa.' };
  }
  if ((config.matching === 'smart' && !config.keyword.split(',').some(term => term.trim())) || (config.matching === 'emoji' && !story) || (config.template === 'default-dm' && config.mediaId) || (config.nextPost && (!comment || config.mediaId)) || (!comment && config.opening) || (comment && !config.opening && (config.capture || config.followUp))) return { error: 'Revisá el disparador y las opciones de la secuencia.' };
  const trigger: FlowGraph['trigger'] = { ...newFlowGraph(live ? 'LIVE_COMMENT' : comment ? 'COMMENT' : 'DM').trigger, mode: config.matching, keyword: config.matching === 'smart' ? config.keyword : '', mediaId: config.mediaId, nextPost: config.nextPost, storyReply: story, publicReply: comment ? config.publicReply || null : null };
  let drafts: QuickCampaignDraft[];
  if (comment && config.opening) {
    const openingGraph: FlowGraph = { trigger, start: 'opening', nodes: [{ id: 'opening', type: 'message', text: `${config.opening.text}\nRespondé exactamente ${config.opening.code} para continuar.`, next: null }] };
    const continuationTrigger: FlowGraph['trigger'] = { ...newFlowGraph('DM').trigger, mode: 'exact', keyword: config.opening.code.toLowerCase() };
    drafts = [{ title: `${config.title} · Comentario`, graph: openingGraph }, { title: `${config.title} · Respuesta privada`, graph: { trigger: continuationTrigger, ...responseNodes(config) } }];
  } else if (comment || live) {
    drafts = [{ title: config.title, graph: { trigger, start: 'response', nodes: [{ id: 'response', type: 'message', text: [config.text, ...config.links.map(link => `${link.title}: ${link.url}`)].join('\n'), next: null }] } }];
  } else {
    drafts = [{ title: config.title, graph: { trigger, ...responseNodes(config) } }];
  }
  const results = drafts.map(draft => ({ ...draft, ...validateFlowGraph(draft.graph) }));
  const invalid = results.find(result => !result.graph);
  if (invalid) return { error: invalid.error ?? 'La secuencia no se puede publicar.' };
  return { drafts: results.map(result => ({ title: result.title, graph: result.graph! })) };
}
