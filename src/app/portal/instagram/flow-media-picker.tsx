'use client';
import { useRef, useState } from 'react';
import { RefreshCw, ExternalLink, Camera } from 'lucide-react';
import type { FlowMediaItem, FlowMediaKind } from '@/lib/flow-media';
import { MediaPreviewImage } from './quick-flow-preview';

export function FlowMediaPicker({ kind, value, onChange, onMediaChange, disabled = false }: { kind: FlowMediaKind; value: string; onChange: (id: string) => void; onMediaChange?: (item: FlowMediaItem) => void; disabled?: boolean }) {
  const currentRequest = useRef(0);
  const [result, setResult] = useState<{ kind: FlowMediaKind; items: FlowMediaItem[]; error: string; loading: boolean } | null>(null);
  const state = result?.kind === kind ? result : null;
  const title = kind === 'stories' ? 'historias activas' : 'publicaciones recientes';
  const selected = state?.items.find(item => item.id === value);
  async function load() {
    const requestId = ++currentRequest.current;
    setResult({ kind, items: [], error: '', loading: true });
    try {
      const response = await fetch(`/api/flow/media?kind=${kind}`, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
      const payload = await response.json();
      if (requestId !== currentRequest.current) return;
      if (!response.ok || !Array.isArray(payload.items)) { setResult({ kind, items: [], error: typeof payload.error === 'string' ? payload.error : 'No pudimos cargar el contenido.', loading: false }); return; }
      setResult({ kind, items: payload.items, error: '', loading: false });
      const current = (payload.items as FlowMediaItem[]).find(item => item.id === value);
      if (current) onMediaChange?.(current);
    } catch { if (requestId === currentRequest.current) setResult({ kind, items: [], error: 'Error de conexión. Podés ingresar el ID manualmente.', loading: false }); }
  }
  return <div className="space-y-2 rounded-xl border border-white/10 bg-[#171925] p-3">
    <button type="button" disabled={disabled || state?.loading} className="flex items-center gap-2 rounded-lg border border-white/12 px-3 py-2 text-xs font-medium text-indigo-200 hover:bg-white/5 disabled:opacity-50" onClick={load}>{state?.loading ? <RefreshCw size={14} className="animate-spin" /> : <Camera size={14} />} {state?.loading ? 'Cargando…' : `Elegir ${title}`}</button>
    {state?.error && <p role="status" className="text-xs leading-relaxed text-amber-200">{state.error}</p>}
    {state && !state.loading && !state.error && (state.items.length ? <><label className="block text-xs font-medium text-slate-300">Seleccioná contenido de Instagram<select aria-label="Contenido disponible en Instagram" value={selected?.id ?? ''} disabled={disabled} onChange={e => { if (e.target.value) { const item = state.items.find(item => item.id === e.target.value); onChange(e.target.value); if (item) onMediaChange?.(item); } }} className="mt-1 block w-full rounded-lg border border-white/10 bg-[#10111b] px-3 py-2 text-xs text-slate-100"><option value="">Seleccionar</option>{state.items.map(item => <option key={item.id} value={item.id}>{item.caption || (item.type === 'VIDEO' ? 'Video' : item.type === 'CAROUSEL_ALBUM' ? 'Carrusel' : 'Contenido')} · {item.timestamp ? new Date(item.timestamp).toLocaleDateString('es-AR') : item.id}</option>)}</select></label>{selected && <div className="flex items-center gap-3 rounded-lg border border-[var(--flow-line)] bg-white p-2"><div className="relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-[var(--flow-soft)] text-indigo-300"><Camera size={18}/><MediaPreviewImage src={selected.thumbnailUrl} label="Contenido seleccionado"/></div><div className="min-w-0 space-y-1"><p className="line-clamp-2 text-xs font-semibold text-white">{selected.caption || (selected.type === 'VIDEO' ? 'Video o reel' : 'Contenido de Instagram')}</p>{selected.timestamp && <p className="text-xs text-slate-400">{new Date(selected.timestamp).toLocaleDateString('es-AR')}</p>}</div></div>}{selected?.permalink && <a href={selected.permalink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-indigo-300">Ver en Instagram <ExternalLink size={12} /></a>}</> : <p className="text-xs text-slate-400">No hay {title} disponibles.</p>)}
  </div>;
}
