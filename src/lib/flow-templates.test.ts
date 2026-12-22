import { expect, it } from 'vitest';
import { flowTemplateGallery } from './flow-templates';
import { validateFlowGraph } from './flow-engine-graph';

it('ships unique templates with connected graphs and explicit customizations before external sends', () => {
  expect(new Set(flowTemplateGallery.map(template => template.id)).size).toBe(flowTemplateGallery.length);
  expect(flowTemplateGallery.length).toBe(9);
  for (const template of flowTemplateGallery) {
    const graph = structuredClone(template.graph);
    for (const node of graph.nodes) if (node.type === 'message') { node.text = node.text.replace('[AGREGÁ TU ENLACE]', 'https://example.test/product'); if (node.urlButtons) node.urlButtons = node.urlButtons.map(button => ({ ...button, url: 'https://example.test/product' })); }
    expect(validateFlowGraph(graph).error, template.id).toBeUndefined();
  }
  const link = flowTemplateGallery.find(template => template.id === 'comment-links')!;
  expect(link.graph.trigger.kind).toBe('COMMENT');
  expect(link.graph.nodes).toHaveLength(1);
  expect(validateFlowGraph(link.graph).error).toBeTruthy();
  expect(link.graph.nodes[0]).toMatchObject({ text: expect.stringContaining('[AGREGÁ TU ENLACE]') });
  expect(validateFlowGraph(flowTemplateGallery.find(template => template.id === 'story-links')?.graph).error).toBeTruthy();
});
