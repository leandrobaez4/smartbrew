import Link from 'next/link';
import { ArrowRight, BookOpen, CircleHelp, MessageCircle, MessageSquareText, Search, ShoppingBag, Sparkles, UsersRound } from 'lucide-react';
import { flowTemplateGallery, type TemplateCategory } from '@/lib/flow-templates';

const categories = [
  { id: 'all', label: 'Todas' }, { id: 'comments', label: 'Comentarios' }, { id: 'stories', label: 'Historias' }, { id: 'messages', label: 'Mensajes' }, { id: 'ai', label: 'IA' }, { id: 'sales', label: 'Captación' },
];
const styles: Record<TemplateCategory, { Icon: typeof BookOpen; icon: string; label: string }> = {
  comments: { Icon: MessageCircle, icon: 'bg-[var(--flow-soft)] text-[var(--flow-primary)]', label: 'Comentario → DM' },
  stories: { Icon: Sparkles, icon: 'bg-[var(--flow-copper-soft)] text-[var(--flow-copper-ink)]', label: 'Historias' },
  messages: { Icon: MessageSquareText, icon: 'bg-[var(--flow-cream)] text-[var(--flow-ink)]', label: 'Mensaje directo' },
  ai: { Icon: CircleHelp, icon: 'bg-cyan-500/15 text-cyan-300', label: 'Inteligencia artificial' },
  sales: { Icon: UsersRound, icon: 'bg-emerald-500/15 text-emerald-300', label: 'Captación de contactos' },
};

function galleryUrl(category: string, search: string) {
  const params = new URLSearchParams({ view: 'flows', category });
  if (search) params.set('q', search);
  return `/portal/instagram?${params.toString()}#plantillas`;
}

export function FlowTemplateGallery({ category: requested, search }: { category?: string; search: string }) {
  const filter = categories.find(item => item.id === requested)?.id ?? 'all';
  const text = search.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const candidates = flowTemplateGallery.filter(item => (filter === 'all' || item.category === filter) && (!text || `${item.title} ${item.description}`.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().includes(text)));
  return <section id="plantillas" className="scroll-mt-3 space-y-5 rounded-2xl border border-white/10 bg-[#171925] p-5 sm:p-6"><header className="flex flex-wrap items-start justify-between gap-3"><div className="space-y-2"><div className="flex items-center gap-2 text-sm font-medium text-indigo-300"><BookOpen className="size-5"/>Plantillas</div><h2 className="text-xl font-semibold text-white">Empezá con un flujo preparado</h2><p className="max-w-2xl text-sm text-slate-400">Elegí un objetivo, adaptá los mensajes y publicá cuando esté listo.</p></div><span className="rounded-full bg-white/5 px-3 py-1.5 text-xs text-slate-300">{candidates.length} plantillas</span></header><form action="/portal/instagram#plantillas" method="get" className="flex flex-wrap gap-2"><input type="hidden" name="view" value="flows"/><input type="hidden" name="category" value={filter}/><label className="relative min-w-40 flex-1"><Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-slate-500"/><input name="q" defaultValue={search} aria-label="Buscar plantilla" placeholder="Buscar por objetivo o función" maxLength={120} className="w-full rounded-lg border border-white/10 bg-[#121420] py-2 pl-9 pr-3 text-sm text-white"/></label><button className="rounded-lg border border-white/10 px-4 py-2 text-sm text-slate-300 hover:bg-white/5">Buscar</button></form><nav aria-label="Categorías de plantillas" className="flex flex-wrap gap-2">{categories.map(item => <Link key={item.id} href={galleryUrl(item.id, search)} aria-current={filter === item.id ? 'page' : undefined} className={`rounded-lg px-3 py-2 text-xs font-medium ${filter === item.id ? 'bg-indigo-500/20 text-indigo-100' : 'border border-white/8 text-slate-300 hover:bg-white/5'}`}>{item.label}</Link>)}</nav><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{candidates.map(template => { const style = styles[template.category]; const Icon = template.id === 'affiliate-products' ? ShoppingBag : style.Icon; return <article key={template.id} className="flex min-w-0 flex-col rounded-xl border border-white/8 bg-[#121420] p-4"><div className="flex items-center gap-3"><span className={`grid size-10 shrink-0 place-items-center rounded-xl ${style.icon}`}><Icon className="size-5"/></span><span className="text-xs text-slate-400">{style.label}</span></div><h3 className="mt-4 font-semibold text-white">{template.title}</h3><p className="mt-2 flex-1 text-sm leading-relaxed text-slate-400">{template.description}</p><Link className="mt-4 flex items-center justify-between gap-2 rounded-lg border border-indigo-400/25 bg-indigo-500/8 px-3 py-2 text-sm font-medium text-indigo-200 hover:bg-indigo-500/15" href={`/portal/instagram?view=flows&flow=new&template=${template.id}`}>Usar plantilla <ArrowRight className="size-4"/></Link></article>; })}</div>{!candidates.length && <p className="rounded-xl border border-dashed border-white/10 py-8 text-center text-sm text-slate-400">No encontramos plantillas para esta búsqueda.</p>}</section>;
}
