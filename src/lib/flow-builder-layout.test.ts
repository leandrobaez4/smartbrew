import { describe, expect, it } from 'vitest';
import { arrangeFlowNodes, flowCanvasEdges } from './flow-builder-layout';
import { flowTemplates, newFlowGraph, validateFlowGraph } from './flow-engine-graph';

describe('flow canvas', () => {
  it('places branching paths on a separate row and labels the real edges', () => {
    const graph = flowTemplates[1].graph;
    const positions = arrangeFlowNodes(graph);
    expect(positions.price.y).toBe(positions.human.y);
    expect(positions.price.x).not.toBe(positions.human.x);
    expect(positions.price.y).toBeGreaterThan(positions.decision.y);
    expect(flowCanvasEdges(graph)).toContainEqual({ source: 'decision', target: 'price', label: 'Sí', index: 0 });
    expect(flowCanvasEdges(graph)).toContainEqual({ source: 'decision', target: 'human', label: 'No', index: 1 });
  });
  it('preserves manual layout coordinates and rejects unknown node references', () => {
    const graph = { ...newFlowGraph(), layout: { welcome: { x: 122, y: 246 } } };
    expect(validateFlowGraph(graph).graph).toEqual(graph);
    expect(validateFlowGraph({ ...graph, layout: { missing: { x: 122, y: 246 } } }).error).toBeTruthy();
  });
  it('keeps unfinished cyclic graphs visible before save rejects the cycle', () => {
    const graph = newFlowGraph();
    graph.nodes = [{ id: 'welcome', type: 'message', text: 'A', next: 'cycle' }, { id: 'cycle', type: 'message', text: 'B', next: 'welcome' }];
    expect(Object.keys(arrangeFlowNodes(graph))).toEqual(['welcome', 'cycle']);
    expect(validateFlowGraph(graph).error).toBeTruthy();
  });
});
