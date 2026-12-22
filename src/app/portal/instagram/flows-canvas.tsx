'use client';

import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Grid2x2, Minus, Plus } from 'lucide-react';
import { arrangeFlowNodes, FLOW_CARD_HEIGHT, FLOW_CARD_WIDTH, flowCanvasEdges, type FlowPosition } from '@/lib/flow-builder-layout';
import type { FlowGraph, FlowNode } from '@/lib/flow-engine-graph';

type Props = { graph: FlowGraph; selected: string; select: (id: string) => void; updateLayout: (layout: FlowGraph['layout']) => void; renderNode: (node: FlowNode, index: number) => ReactNode; editable: boolean };
const control = 'inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2 py-1.5 text-xs text-slate-200 disabled:opacity-50';

export function FlowsCanvas({ graph, selected, select, updateLayout, renderNode, editable }: Props) {
  const [zoom, setZoom] = useState(0.85);
  const [drag, setDrag] = useState<{ id: string; position: FlowPosition } | null>(null);
  const pointer = useRef<{ id: string; x: number; y: number; position: FlowPosition; moved: boolean } | null>(null);
  const auto = arrangeFlowNodes(graph);
  const positions = { ...auto, ...graph.layout, ...(drag ? { [drag.id]: drag.position } : {}) };
  const width = Math.max(330, ...Object.values(positions).map(position => position.x + FLOW_CARD_WIDTH + 28));
  const height = Math.max(340, ...Object.values(positions).map(position => position.y + FLOW_CARD_HEIGHT + 32));
  const edges = flowCanvasEdges(graph);
  const start = positions[graph.start];

  function begin(event: PointerEvent<HTMLElement>, id: string) {
    if (!editable || event.button !== 0) return;
    pointer.current = { id, x: event.clientX, y: event.clientY, position: positions[id], moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent<HTMLElement>) {
    const initial = pointer.current;
    if (!initial) return;
    const dx = (event.clientX - initial.x) / zoom;
    const dy = (event.clientY - initial.y) / zoom;
    if (Math.abs(dx) + Math.abs(dy) < 5 && !initial.moved) return;
    initial.moved = true;
    const position = { x: Math.round(Math.min(6000, Math.max(12, initial.position.x + dx))), y: Math.round(Math.min(6000, Math.max(110, initial.position.y + dy))) };
    setDrag({ id: initial.id, position });
  }
  function end() {
    if (drag && pointer.current?.moved) updateLayout({ ...positions, [drag.id]: drag.position });
    pointer.current = null;
    setDrag(null);
  }

  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-slate-400">Seleccioná un paso para editarlo. Arrastrá su tarjeta para moverlo.</span><div className="flex items-center gap-1"><button type="button" className={control} disabled={!editable} onClick={() => updateLayout(undefined)}><Grid2x2 size={14}/> Ordenar</button><button type="button" className={control} aria-label="Alejar" onClick={() => setZoom(value => Math.max(0.5, value - 0.1))} disabled={zoom <= 0.5}><Minus size={14}/></button><span className="text-xs tabular-nums text-slate-400">{Math.round(zoom * 100)}%</span><button type="button" className={control} aria-label="Acercar" onClick={() => setZoom(value => Math.min(1.5, value + 0.1))} disabled={zoom >= 1.5}><Plus size={14}/></button></div></div>
    <div className="max-h-[720px] min-h-[360px] overflow-auto rounded-xl border border-slate-700 bg-[#f4f3e8] [background-image:radial-gradient(var(--flow-accent-line)_1px,transparent_1px)] [background-size:20px_20px]">
      <div style={{ width: width * zoom, height: height * zoom }} className="relative">
        <div style={{ width, height, transform: `scale(${zoom})`, transformOrigin: 'top left' }} className="absolute left-0 top-0">
          <svg aria-hidden="true" viewBox={`0 0 ${width} ${height}`} width={width} height={height} className="pointer-events-none absolute inset-0 text-slate-400">
            <defs><marker id="flow-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="var(--flow-primary, #086b73)"/></marker></defs>
            {start && <path d={`M ${start.x + FLOW_CARD_WIDTH / 2} 88 V ${start.y - 3}`} stroke="var(--flow-primary, #086b73)" strokeWidth={2} markerEnd="url(#flow-arrow)" fill="none"/>}
            {edges.map(edge => { const source = positions[edge.source]; const target = positions[edge.target]; if (!source || !target) return null; const x1 = source.x + FLOW_CARD_WIDTH / 2; const y1 = source.y + FLOW_CARD_HEIGHT; const x2 = target.x + FLOW_CARD_WIDTH / 2; const y2 = target.y - 3; const mid = (y1 + y2) / 2; return <g key={`${edge.source}-${edge.index}`}><path d={`M ${x1} ${y1} C ${x1} ${mid}, ${x2} ${mid}, ${x2} ${y2}`} fill="none" stroke="var(--flow-primary, #086b73)" strokeWidth={2} markerEnd="url(#flow-arrow)"/>{edge.label && <text textAnchor="middle" x={(x1 + x2) / 2} y={mid - 4} fill="var(--flow-primary, #086b73)" fontSize={12} fontWeight={600} stroke="#f4f3e8" strokeWidth={3} paintOrder="stroke">{edge.label}</text>}</g>; })}
          </svg>
          {start && <div style={{ left: start.x, top: 30, width: FLOW_CARD_WIDTH }} className="absolute rounded-xl border border-indigo-400/40 bg-indigo-950 p-3 text-center text-sm font-semibold text-indigo-300">Inicio · {graph.trigger.kind === 'LIVE_COMMENT' ? 'Comentario en vivo' : graph.trigger.kind === 'COMMENT' ? 'Comentario' : graph.trigger.storyReply ? 'Respuesta a historia' : 'Mensaje directo'}</div>}
          {graph.nodes.map((node, index) => <button type="button" key={node.id} onPointerDown={event => begin(event, node.id)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onClick={() => select(node.id)} style={{ left: positions[node.id].x, top: positions[node.id].y, width: FLOW_CARD_WIDTH, height: FLOW_CARD_HEIGHT, touchAction: editable ? 'none' : 'auto' }} className={`absolute flex flex-col overflow-hidden rounded-xl border bg-white p-3 text-left ${editable ? 'cursor-grab active:cursor-grabbing' : ''} ${selected === node.id ? 'border-indigo-400 ring-2 ring-indigo-500/30' : 'border-slate-700 hover:border-slate-500'}`}>{renderNode(node, index)}</button>)}
        </div>
      </div>
    </div>
  </div>;
}
