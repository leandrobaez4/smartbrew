import Link from 'next/link';
import { Activity, ChevronRight, CircleHelp, FlaskConical, Camera, LayoutDashboard, LogOut, Settings2, Workflow, Users, MessagesSquare, BrainCircuit, ChartNoAxesColumnIncreasing, Package, UsersRound, Cable } from 'lucide-react';
import { logoutPortal } from './actions';
import { FlowBrand } from '../flow-brand';

export const viewLabels = {
  overview: 'Resumen',
  flows: 'Flujos y plantillas',
  automations: 'Reglas rápidas',
  inbox: 'Inbox',
  contacts: 'Contactos',
  knowledge: 'IA y conocimiento',
  catalog: 'Catálogo',
  analytics: 'Analytics',
  integrations: 'Integraciones',
  team: 'Equipo',
  activity: 'Actividad',
  settings: 'Configuración',
  review: 'Revisión de Meta',
} as const;

export type DashboardView = keyof typeof viewLabels;
export const dashboardHref = (view: DashboardView) => view === 'overview' ? '/portal/instagram' : `/portal/instagram?view=${view}`;

const views = [
  { id: 'overview', icon: LayoutDashboard },
  { id: 'flows', icon: Workflow },
  { id: 'automations', icon: Activity },
  { id: 'inbox', icon: MessagesSquare },
  { id: 'contacts', icon: Users },
  { id: 'knowledge', icon: BrainCircuit },
  { id: 'catalog', icon: Package },
  { id: 'analytics', icon: ChartNoAxesColumnIncreasing },
  { id: 'integrations', icon: Cable },
  { id: 'team', icon: UsersRound },
  { id: 'activity', icon: Activity },
  { id: 'settings', icon: Settings2 },
  { id: 'review', icon: FlaskConical },
] as const;

export default function DashboardShell({ view, review, email, username, connected, reviewExpiresAt, subtitle, children, workspaceSwitcher, allowedViews }: {
  view: DashboardView;
  review: boolean;
  email: string;
  username?: string;
  connected: boolean;
  reviewExpiresAt?: string;
  subtitle: string;
  children: React.ReactNode;
  workspaceSwitcher?: React.ReactNode;
  allowedViews: DashboardView[];
}) {
  return <div className="min-h-screen bg-[#10111b] text-slate-100 antialiased lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
    <aside className="flex min-w-0 flex-col border-b border-white/8 bg-[#141521] lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto lg:border-b-0 lg:border-r">
      <div className="flex items-center justify-between gap-3 px-5 py-5 lg:px-6 lg:py-7">
        <FlowBrand compact />
        <form action={logoutPortal} className="lg:hidden"><button aria-label="Cerrar sesión" className="grid size-10 cursor-pointer place-items-center rounded-lg text-slate-400 hover:bg-white/5 hover:text-white"><LogOut className="size-5" /></button></form>
      </div>
      {workspaceSwitcher}
      <div className="mx-4 mb-5 hidden items-center gap-3 rounded-xl border border-white/8 bg-[#1b1d2a] p-3 lg:flex">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-fuchsia-500/10 text-pink-300"><Camera className="size-5" /></span>
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-white">{username ? `@${username}` : 'Conectar Instagram'}</p><p className="mt-1 flex items-center gap-1.5 text-xs text-slate-400"><span className={`size-1.5 rounded-full ${connected ? 'bg-emerald-400' : 'bg-amber-400'}`} />{connected ? 'Conectado' : 'Pendiente'}</p></div>
        {allowedViews.includes('settings') && <Link href={dashboardHref('settings')} aria-label="Configurar Instagram" className="rounded-md p-1 text-slate-500 hover:text-white"><ChevronRight className="size-4" /></Link>}
      </div>
      <nav aria-label="Navegación de Flow" className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-4">
        {views.filter(item => allowedViews.includes(item.id)).map(({ id, icon: Icon }) => <Link key={id} href={dashboardHref(id)} aria-current={view === id ? 'page' : undefined} className={`flex min-h-9 shrink-0 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-indigo-400 ${view === id ? 'bg-indigo-500/15 text-indigo-200' : 'text-slate-400 hover:bg-white/5 hover:text-white'}`}><Icon className="size-[18px] shrink-0" />{viewLabels[id]}</Link>)}
      </nav>
      <div className="mt-auto hidden space-y-3 p-4 lg:block">
        <a href="https://www.smartbrew.tech/politica-de-privacidad" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-400 hover:bg-white/5 hover:text-white"><CircleHelp className="size-[18px]" />Privacidad</a>
        <div className="flex items-center gap-3 border-t border-white/8 pt-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-indigo-500/15 text-sm font-semibold text-indigo-300">{email.slice(0, 2).toLocaleUpperCase('es')}</span>
          <div className="min-w-0 flex-1"><p className="truncate text-xs font-medium text-slate-200" title={email}>{email}</p><p className="mt-0.5 text-xs text-slate-500">{review ? 'Acceso de Meta' : 'Mi espacio'}</p></div>
          <form action={logoutPortal}><button aria-label="Cerrar sesión" title="Cerrar sesión" className="grid size-8 cursor-pointer place-items-center rounded-lg text-slate-400 hover:bg-white/5 hover:text-white"><LogOut className="size-4" /></button></form>
        </div>
      </div>
    </aside>
    <main className="min-w-0">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 bg-[#141521]/70 px-5 py-4 text-sm sm:px-8 lg:px-10">
        <div className="flex min-w-0 items-center gap-2 text-slate-400"><span>Instagram</span><ChevronRight className="size-3.5" /><span className="font-medium text-slate-200">{viewLabels[view]}</span></div>
        <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${connected ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-300' : 'border-amber-400/20 bg-amber-400/10 text-amber-200'}`}><span className="size-1.5 rounded-full bg-current" />{connected ? 'Instagram conectado' : 'Conexión pendiente'}</span>
      </header>
      <div className="mx-auto max-w-[1440px] space-y-7 px-5 py-7 sm:px-8 sm:py-9 lg:px-10">
        <div className="space-y-2"><h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">{viewLabels[view]}</h1><p className="max-w-2xl text-sm leading-relaxed text-slate-400 sm:text-base">{subtitle}</p>{reviewExpiresAt && <p className="text-xs font-medium text-indigo-300">Acceso de revisión de Meta · Vence {reviewExpiresAt}</p>}</div>
        {children}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 py-4 text-xs text-slate-500 lg:hidden"><span>{email}</span><a href="https://www.smartbrew.tech/politica-de-privacidad" className="hover:text-slate-300">Política de privacidad</a></footer>
      </div>
    </main>
  </div>;
}
