import { expect, it } from 'vitest';
import { flowTemplateGallery } from './flow-templates';
import { validateFlowGraph } from './flow-engine-graph';
import { buildQuickCampaign, type QuickCampaign } from './flow-quick-campaign';

it('ships unique templates with connected graphs and explicit customizations before external sends', () => {
  expect(new Set(flowTemplateGallery.map(template => template.id)).size).toBe(flowTemplateGallery.length);
  expect(flowTemplateGallery.length).toBeGreaterThanOrEqual(18);
  expect(flowTemplateGallery.map(template => template.id)).toEqual(expect.arrayContaining(['comment-links', 'story-links', 'default-dm', 'ai-faq', 'capture-email', 'qualify-lead', 'affiliate-products', 'ask-price', 'handoff']));
  for (const template of flowTemplateGallery) {
    const graph = structuredClone(template.graph);
    const requiresLink = graph.nodes.some(node => node.type === 'message' && (node.text.includes('[AGREGÁ TU ENLACE]') || node.urlButtons?.some(button => !button.url)));
    if (requiresLink) expect(validateFlowGraph(graph).error, template.id).toBeTruthy();
    for (const node of graph.nodes) if (node.type === 'message') { node.text = node.text.replace('[AGREGÁ TU ENLACE]', 'https://example.test/product'); if (node.urlButtons) node.urlButtons = node.urlButtons.map(button => ({ ...button, url: 'https://example.test/product' })); }
    expect(validateFlowGraph(graph).error, template.id).toBeUndefined();
    expect(template.goals.length, template.id).toBeGreaterThan(0);
    expect(new Set(template.goals).size).toBe(template.goals.length);
    expect(template.source).toBe(graph.trigger.kind === 'LIVE_COMMENT' ? 'live' : graph.trigger.kind === 'COMMENT' ? 'comment' : graph.trigger.storyReply ? 'story' : 'dm');
    if (template.source === 'comment' || template.source === 'live') expect(graph.nodes, template.id).toHaveLength(1);
  }
  const link = flowTemplateGallery.find(template => template.id === 'comment-links')!;
  expect(link.graph.trigger.kind).toBe('COMMENT');
  expect(link.graph.nodes).toHaveLength(1);
  expect(validateFlowGraph(link.graph).error).toBeTruthy();
  expect(link.graph.nodes[0]).toMatchObject({ text: expect.stringContaining('[AGREGÁ TU ENLACE]') });
  expect(validateFlowGraph(flowTemplateGallery.find(template => template.id === 'story-links')?.graph).error).toBeTruthy();
});

it('maps every guided variant onto a valid existing wizard campaign without introducing unsupported events', () => {
  const defaults: Omit<QuickCampaign, 'template'> = { title: 'Plantilla', mediaId: null, matching: 'any', keyword: '', text: '¡Gracias por escribir!', publicReply: '', links: [], opening: null, capture: null, followUp: null };
  for (const template of flowTemplateGallery) {
    if (template.mode === 'advanced') {
      expect(template.guided).toBeUndefined();
      continue;
    }
    const { template: wizard, preset } = template.guided;
    expect(wizard).toBe(template.source === 'live' ? 'live-reply' : template.source === 'comment' ? 'comment-links' : template.source === 'story' ? 'story-links' : 'default-dm');
    const linkRequired = wizard !== 'default-dm' || Boolean(preset.buttonTitle);
    const campaign: QuickCampaign = { ...defaults, template: wizard, title: preset.title ?? defaults.title, matching: preset.matching ?? defaults.matching, keyword: preset.keyword ?? defaults.keyword, text: preset.text ?? defaults.text, publicReply: preset.publicReply ?? defaults.publicReply, links: linkRequired ? [{ title: preset.buttonTitle ?? 'Ver más', url: 'https://example.test/resource' }] : [] };
    const result = buildQuickCampaign(campaign);
    expect(result.error, template.id).toBeUndefined();
    expect(result.drafts?.length).toBe(1);
    if (template.source === 'comment' || template.source === 'live') expect(result.drafts?.[0]?.graph.nodes.length).toBe(1);
  }
});
