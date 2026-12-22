import { flowNodeTargets, type FlowGraph } from './flow-engine-graph';

export const FLOW_CARD_WIDTH = 220;
export const FLOW_CARD_HEIGHT = 114;
export type FlowPosition = { x: number; y: number };

export function arrangeFlowNodes(graph: FlowGraph): Record<string, FlowPosition> {
  const ids = new Set(graph.nodes.map(node => node.id));
  const incoming = new Map(graph.nodes.map(node => [node.id, 0]));
  for (const node of graph.nodes) {
    for (const target of flowNodeTargets(node)) {
      if (target && ids.has(target)) incoming.set(target, (incoming.get(target) ?? 0) + 1);
    }
  }
  const depths = new Map(graph.nodes.map(node => [node.id, 1]));
  const queue = graph.nodes.filter(node => incoming.get(node.id) === 0);
  const handled = new Set<string>();
  while (queue.length) {
    const node = queue.shift()!;
    handled.add(node.id);
    for (const target of flowNodeTargets(node)) {
      if (!target || !ids.has(target)) continue;
      depths.set(target, Math.max(depths.get(target) ?? 1, (depths.get(node.id) ?? 1) + 1));
      const count = (incoming.get(target) ?? 1) - 1;
      incoming.set(target, count);
      if (count === 0) queue.push(graph.nodes.find(item => item.id === target)!);
    }
  }
  // The editor may temporarily contain cycles while connecting steps. Keep all
  // cards visible, then let graph validation reject cycles at save time.
  const lastDepth = Math.max(1, ...depths.values());
  const rows = new Map<number, string[]>();
  for (const node of graph.nodes) {
    const depth = handled.has(node.id) ? (depths.get(node.id) ?? 1) : lastDepth + 1;
    rows.set(depth, [...(rows.get(depth) ?? []), node.id]);
  }
  const maximumWidth = Math.max(1, ...[...rows.values()].map(ids => ids.length));
  const positions: Record<string, FlowPosition> = Object.create(null);
  for (const [depth, row] of rows) {
    const spacing = FLOW_CARD_WIDTH + 34;
    const left = 22 + Math.floor((maximumWidth - row.length) * spacing / 2);
    row.forEach((id, index) => { positions[id] = { x: left + index * spacing, y: 20 + depth * 174 }; });
  }
  return positions;
}

export function flowCanvasEdges(graph: FlowGraph) {
  return graph.nodes.flatMap(node => flowNodeTargets(node).flatMap((target, index) => {
    if (!target || !graph.nodes.some(item => item.id === target)) return [];
    const label = node.type === 'condition' ? (index === 0 ? 'Sí' : 'No') : node.type === 'randomizer' ? `${node.paths[index].weight}%` : node.type === 'ai' && index > 0 ? 'Sin respuesta' : '';
    return [{ source: node.id, target, label, index }];
  }));
}
