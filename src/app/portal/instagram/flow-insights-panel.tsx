import { Activity, ArrowDownRight, ArrowUpRight, Clock, MessageCircle, Send, Users, Workflow } from 'lucide-react';
import { comparePeriods, readFlowInsights } from '@/lib/flow-insights';
import { card } from './automation-panel';

const number = new Intl.NumberFormat('es-AR');
function duration(seconds: number | null) {
  if (seconds === null) return '—';
  if (seconds < 60) return `${seconds} s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  return `${Math.round(seconds / 360) / 10} h`;
}
export async function FlowInsightsPanel({ connectionId, authorizedAt, period, now }: { connectionId: string; authorizedAt: Date; period: 7 | 14 | 30; now: Date }) {
  const result = await readFlowInsights(connectionId, authorizedAt, period, now);
  const cards = [
    { icon: Workflow, title: 'Flujos actualmente activos', count: result.activeFlows, previous: null },
    { icon: Activity, title: 'Flujos ejecutados', count: result.runs, previous: result.previousRuns },
    { icon: Send, title: 'Mensajes de flujo aceptados', count: result.messages, previous: result.previousMessages },
    { icon: Users, title: 'Contactos nuevos registrados', count: result.newContacts, previous: result.previousContacts },
  ];
  return <section className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-xl font-semibold text-white">Rendimiento de automatizaciones</h2><p className="mt-1 text-xs text-slate-400">Autorización vigente · Últimos {period} días</p></div><span className="rounded-lg border border-white/8 px-3 py-2 text-xs text-slate-400">{result.previousAvailable ? `Comparación con los ${period} días anteriores` : 'Comparación disponible con historial de 7 o 14 días'}</span></div><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{cards.map(({ icon: Icon, title, count, previous }) => { const change = previous === null ? null : comparePeriods(count, previous); return <article key={title} className={card}><div className="flex justify-between gap-2 text-sm text-slate-400"><span>{title}</span><Icon size={19} className="shrink-0 text-indigo-300"/></div><strong className="block text-3xl text-white tabular-nums">{number.format(count)}</strong>{previous !== null && <p className="flex items-center gap-1 text-xs text-slate-400">{change !== null && (change >= 0 ? <ArrowUpRight size={14} className="text-emerald-300"/> : <ArrowDownRight size={14} className="text-amber-300"/>)}{change !== null ? `${change > 0 ? '+' : ''}${change}%` : 'Sin base porcentual'} · antes {number.format(previous)}</p>}</article>; })}</div><div className="grid gap-4 lg:grid-cols-[1fr_2fr]"><article className={card}><div className="flex items-center gap-2 text-sm text-slate-300"><Clock size={19} className="text-indigo-300"/> Tiempo promedio de primera respuesta registrada</div><strong className="text-3xl tabular-nums text-white">{duration(result.firstResponse.seconds)}</strong><p className="text-xs text-slate-400">{number.format(result.firstResponse.responding)} conversaciones con respuesta aceptada posterior a su primer DM del período.</p></article><section className={card}><div className="flex items-center gap-2"><MessageCircle size={20} className="text-indigo-300"/><h3 className="font-semibold text-white">Publicaciones con más respuestas</h3></div>{result.posts.length ? <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="text-slate-400"><tr><th className="py-2">Publicación</th><th className="py-2 text-right">Comentarios registrados</th><th className="py-2 text-right">Respuestas aceptadas</th></tr></thead><tbody>{result.posts.map(post => <tr key={post.id} className="border-t border-white/8 text-slate-200"><td className="py-3 pr-3 font-mono">{post.id}</td><td className="py-3 text-right">{number.format(post.comments)}</td><td className="py-3 text-right">{number.format(post.accepted)}</td></tr>)}</tbody></table></div> : <p className="text-sm text-slate-400">Todavía no hay comentarios registrados con ID de publicación en este período.</p>}</section></div></section>;
}
