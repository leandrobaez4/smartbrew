import { describe, expect, it } from 'vitest';
import { flowTemplates, newFlowGraph, pickFlowPath, validateFlowGraph } from './flow-engine-graph';

describe('published flow graphs', () => {
  it.each(flowTemplates.map(template => [template.title, template.graph] as const))('accepts the %s template', (_title, graph) => {
    expect(validateFlowGraph(graph).graph).toEqual(graph);
  });
  it('rejects inaccessible steps and cycles', () => {
    const graph = newFlowGraph();
    expect(validateFlowGraph({ ...graph, nodes: [{ id: 'welcome', type: 'message', text: 'hola', next: 'welcome' }] }).error).toBeTruthy();
    expect(validateFlowGraph({ ...graph, nodes: [...graph.nodes, { id: 'lost', type: 'handoff' }] }).error).toBeTruthy();
  });
  it('requires at least one non-empty keyword in a smart list', () => {
    const graph = newFlowGraph();
    expect(validateFlowGraph({ ...graph, trigger: { ...graph.trigger, keyword: ' , , ' } }).error).toBeTruthy();
    expect(validateFlowGraph({ ...graph, trigger: { ...graph.trigger, keyword: 'info, precio' } }).graph).toBeTruthy();
  });
  it('rejects comment sequences without verified DM interaction', () => {
    expect(validateFlowGraph({ ...flowTemplates[1].graph, trigger: newFlowGraph('COMMENT').trigger }).error).toBeTruthy();
    expect(validateFlowGraph({ ...newFlowGraph('COMMENT'), nodes: [{ id: 'welcome', type: 'product', next: null }] }).graph).toBeTruthy();
  });
  it('validates payload byte length and story scope', () => {
    expect(validateFlowGraph({ ...newFlowGraph(), nodes: [{ id: 'welcome', type: 'message', text: '🎁'.repeat(300), next: null }] }).error).toBeTruthy();
    const graph = newFlowGraph();
    expect(validateFlowGraph({ ...graph, trigger: { ...graph.trigger, mediaId: '1234' } }).error).toBeTruthy();
    expect(validateFlowGraph({ ...graph, trigger: { ...graph.trigger, mediaId: '1234', storyReply: true } }).graph).toBeTruthy();
  });
});

it('rejects capture fields that represent credentials or unsafe keys', () => {
  for (const field of ['__proto__', 'password', 'credit_card', 'TOKEN']) {
    const graph = structuredClone(flowTemplates[2].graph);
    graph.nodes = graph.nodes.map(node => node.type === 'wait' ? { ...node, field } : node);
    expect(validateFlowGraph(graph).error).toBeTruthy();
  }
});

it('accepts HTTPS web buttons only for direct messages and excludes conflicting quick replies', () => {
  const graph = newFlowGraph();
  const node = { id: 'welcome', type: 'message', text: 'Te dejo los enlaces', next: null, urlButtons: [{ title: 'Ver producto', url: 'https://example.test/producto' }] };
  expect(validateFlowGraph({ ...graph, nodes: [node] }).graph).toBeTruthy();
  expect(validateFlowGraph({ ...graph, nodes: [{ ...node, urlButtons: [{ title: '', url: '' }] }] }).error).toBeTruthy();
  expect(validateFlowGraph({ ...graph, nodes: [{ ...node, urlButtons: [{ title: 'Oferta', url: 'javascript:alert(1)' }] }] }).error).toBeTruthy();
  expect(validateFlowGraph({ ...graph, nodes: [{ ...node, urlButtons: [{ title: 'Oferta', url: 'https://user:password@example.test/' }] }] }).error).toBeTruthy();
  expect(validateFlowGraph({ ...graph, nodes: [{ ...node, text: 'x'.repeat(641) }] }).error).toBeTruthy();
  expect(validateFlowGraph({ ...graph, nodes: [{ ...node, quickReplies: ['Sí'] }] }).error).toBeTruthy();
  expect(validateFlowGraph({ ...newFlowGraph('COMMENT'), nodes: [node] }).error).toBeTruthy();
});

it('includes emoji trigger mode only for story replies', () => {
  const graph = newFlowGraph();
  expect(validateFlowGraph({ ...graph, trigger: { ...graph.trigger, mode: 'emoji', keyword: '' } }).error).toBeTruthy();
  expect(validateFlowGraph({ ...graph, trigger: { ...graph.trigger, mode: 'emoji', keyword: '', storyReply: true } }).graph).toBeTruthy();
});

it('supports conditional field/tag branching, removal and terminal close without changing old graph types', () => {
  const graph = newFlowGraph();
  const nodes = [
    { id: 'welcome', type: 'message', text: 'Hola', next: 'tag' },
    { id: 'tag', type: 'tag', tag: 'lead', operation: 'remove', next: 'condition' },
    { id: 'condition', type: 'condition', source: 'field', field: 'interes', value: 'precio', yes: 'close', no: null },
    { id: 'close', type: 'close' },
  ];
  expect(validateFlowGraph({ ...graph, nodes }).graph).toBeTruthy();
  expect(validateFlowGraph({ ...graph, nodes: nodes.map(node => node.type === 'condition' ? { ...node, field: undefined } : node) }).error).toBeTruthy();
});

it('accepts an explicit AI fallback edge and rejects missing fallback destinations', () => {
  const graph = newFlowGraph();
  const nodes = [{ id: 'welcome', type: 'ai', next: null, fallback: 'human' }, { id: 'human', type: 'handoff' }];
  expect(validateFlowGraph({ ...graph, nodes }).graph).toBeTruthy();
  expect(validateFlowGraph({ ...graph, nodes: nodes.slice(0, 1) }).error).toBeTruthy();
});

it('splits traffic by percentage with distinct connected variation destinations', () => {
  const randomizer = { id: 'split', type: 'randomizer' as const, sticky: true, paths: [{ weight: 25, next: 'a' }, { weight: 75, next: 'b' }] };
  const graph = { ...newFlowGraph(), nodes: [{ id: 'welcome', type: 'message', text: 'Hola', next: 'split' }, randomizer, { id: 'a', type: 'message', text: 'A', next: null }, { id: 'b', type: 'message', text: 'B', next: null }] };
  expect(validateFlowGraph(graph).graph).toBeTruthy();
  expect(pickFlowPath(randomizer, 0).next).toBe('a');
  expect(pickFlowPath(randomizer, 0.24999).next).toBe('a');
  expect(pickFlowPath(randomizer, 0.25).next).toBe('b');
  expect(pickFlowPath(randomizer, 0.99).next).toBe('b');
  expect(validateFlowGraph({ ...graph, nodes: graph.nodes.map(node => node === randomizer ? { ...randomizer, paths: [{ weight: 30, next: 'a' }, { weight: 75, next: 'b' }] } : node) }).error).toBeTruthy();
});

it('limits live comment automations to a single private text reply', () => {
  const graph = newFlowGraph('LIVE_COMMENT');
  expect(validateFlowGraph(graph).graph).toEqual(graph);
  expect(validateFlowGraph({ ...graph, trigger: { ...graph.trigger, mediaId: '123' } }).graph).toBeTruthy();
  for (const change of [{ mode: 'intent' }, { mode: 'emoji' }, { nextPost: true }, { storyReply: true }, { publicReply: 'Gracias' }]) {
    expect(validateFlowGraph({ ...graph, trigger: { ...graph.trigger, ...change } }).error).toBeTruthy();
  }
  const node = graph.nodes[0];
  for (const change of [{ type: 'product' }, { type: 'ai' }, { next: 'delay' }, { quickReplies: ['Sí'] }, { urlButtons: [{ title: 'Ver', url: 'https://example.invalid' }] }]) {
    expect(validateFlowGraph({ ...graph, nodes: [{ ...node, ...change }] }).error).toBeTruthy();
  }
  expect(validateFlowGraph({ ...graph, nodes: [{ ...node, next: 'delay' }, { id: 'delay', type: 'delay', minutes: 1, next: null }] }).error).toBeTruthy();
});
