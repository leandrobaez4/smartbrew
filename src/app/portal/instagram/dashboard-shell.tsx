import Link from 'next/link';
import { Activity, ChevronRight, ChevronDown, CircleHelp, FlaskConical, Camera, LayoutDashboard, LogOut, Settings2, Workflow, Users, MessagesSquare, BrainCircuit, ChartNoAxesColumnIncreasing, Package, UsersRound, Cable } from 'lucide-react';
import { logoutPortal } from './actions';
import { FlowBrand } from '../flow-brand';

export const viewLabels = {
  overview: 'Inicio',
  flows: 'Automatizaciones',
  automations: 'Reglas rápidas',
  inbox: 'Bandeja de entrada',
  contacts: 'Contactos',
  knowledge: 'Inteligencia artificial',
  catalog: 'Catálogo',
  analytics: 'Estadísticas',
  integrations: 'Integraciones',
  team: 'Equipo',
  activity: 'Actividad',
  settings: 'Configuración',
  review: 'Revisión de Meta',
} as const;

export type DashboardView = keyof typeof viewLabels;
export const dashboardHref = (view: DashboardView) => view === 'overview' ? '/portal/instagram' : `/portal/instagram?view=${view}`;
const nav = [
  { id: 'overview', icon: LayoutDashboard }, { id: 'flows', icon: Workflow }, { id: 'inbox', icon: MessagesSquare },
  { id: 'contacts', icon: Users }, { id: 'knowledge', icon: BrainCircuit }, { id: 'analytics', icon: ChartNoAxesColumnIncreasing },
] as const;
const settings = [
  { id: 'settings', icon: Camera, label: 'Mi Instagram' }, { id: 'automations', icon: Activity, label: 'Reglas rápidas' },
  { id: 'catalog', icon: Package, label: 'Catálogo' }, { id: 'integrations', icon: Cable, label: 'Integraciones' },
  { id: 'team', icon: UsersRound, label: 'Equipo' }, { id: 'activity', icon: Activity, label: 'Registro de actividad' },
  { id: 'review', icon: FlaskConical, label: 'Revisión de Meta' },
] as const;

export default function DashboardShell({ view, review, email, username, connected, reviewExpiresAt, subtitle, children, workspaceSwitcher, allowedViews }: {
  view: DashboardView; review: boolean; email: string; username?: string; connected: boolean; reviewExpiresAt?: string; subtitle: string;
  children: React.ReactNode; workspaceSwitcher?: React.ReactNode; allowedViews: DashboardView[];
}) {
  const availableSettings = settings.filter(item => allowedViews.includes(item.id));
  const inSettings = availableSettings.some(item => item.id === view);
  return <div className="flow-dashboard min-h-screen antialiased lg:grid lg:grid-cols-[226px_minmax(0,1fr)]">
    <aside className="flex min-w-0 flex-col border-b border-[var(--flow-line)] bg-white lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto lg:border-b-0 lg:border-r">
      <div className="flex items-center justify-between gap-3 px-5 py-5 lg:py-6"><FlowBrand compact /><form action={logoutPortal} className="lg:hidden"><button aria-label="Cerrar sesión" className="grid size-10 cursor-pointer place-items-center rounded-lg text-[var(--flow-muted)] hover:bg-[var(--flow-neutral)]"><LogOut size={20}/></button></form></div>
      {workspaceSwitcher}
      <nav aria-label="Navegación de Flow" className="flex flex-wrap gap-1 px-3 pb-3 lg:flex-col lg:px-3">
        {nav.filter(item => allowedViews.includes(item.id)).map(({ id, icon: Icon }) => <Link key={id} href={dashboardHref(id)} aria-current={view === id ? 'page' : undefined} className={`flex min-h-11 shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${view === id ? 'bg-[var(--flow-soft)] text-[var(--flow-primary)]' : 'text-[var(--flow-muted)] hover:bg-[var(--flow-neutral)] hover:text-[var(--flow-ink)]'}`}><Icon size={18} className="shrink-0"/>{viewLabels[id]}</Link>)}
        {Boolean(availableSettings.length) && <details open={inSettings || undefined} className="group min-w-0 lg:mt-2"><summary className={`flex min-h-11 list-none cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium [&::-webkit-details-marker]:hidden ${inSettings ? 'bg-[var(--flow-soft)] text-[var(--flow-primary)]' : 'text-[var(--flow-muted)] hover:bg-[var(--flow-neutral)]'}`}><Settings2 size={18}/><span className="grow">Configuración</span><ChevronDown size={15} className="group-open:rotate-180"/></summary><div className="mt-1 space-y-1 pl-3">{availableSettings.map(({ id, icon: Icon, label }) => <Link key={id} href={dashboardHref(id)} aria-current={view === id ? 'page' : undefined} className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium ${view === id ? 'bg-[var(--flow-soft)] text-[var(--flow-primary)]' : 'text-[var(--flow-muted)] hover:bg-[var(--flow-neutral)]'}`}><Icon size={16}/>{label}</Link>)}</div></details>}
      </nav>
      <div className="mt-auto hidden space-y-3 p-4 lg:block"><div className="rounded-xl border border-[var(--flow-line)] p-3"><div className="flex items-center gap-2"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#fceaf1] text-[#bb5188]"><Camera size={16}/></span><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-[var(--flow-ink)]">{username ? `@${username}` : 'Instagram'}</p><p className="mt-1 flex items-center gap-1.5 text-[11px] text-[var(--flow-muted)]"><span className={`size-1.5 rounded-full ${connected ? 'bg-emerald-500' : 'bg-amber-500'}`}/>{connected ? 'Conectado' : 'Pendiente'}</p></div>{allowedViews.includes('settings') && <Link href={dashboardHref('settings')} aria-label="Configurar Instagram"><ChevronRight size={16} className="text-[var(--flow-muted)]"/></Link>}</div></div><a href="https://www.smartbrew.tech/politica-de-privacidad" className="flex items-center gap-2 px-2 py-2 text-xs text-[var(--flow-muted)]"><CircleHelp size={17}/> Privacidad y ayuda</a><div className="flex items-center gap-2 border-t border-[var(--flow-line)] pt-3"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--flow-soft)] text-xs font-semibold text-[var(--flow-primary)]">{email.slice(0, 2).toLocaleUpperCase('es')}</span><div className="min-w-0 flex-1"><p className="truncate text-xs font-medium text-[var(--flow-ink)]" title={email}>{email}</p><p className="text-[11px] text-[var(--flow-muted)]">{review ? 'Acceso de Meta' : 'Mi perfil'}</p></div><form action={logoutPortal}><button aria-label="Cerrar sesión" title="Cerrar sesión" className="grid size-8 cursor-pointer place-items-center rounded-lg text-[var(--flow-muted)] hover:bg-[var(--flow-neutral)]"><LogOut size={16}/></button></form></div></div>
    </aside>
    <main className="min-w-0"><header className="flex min-h-16 flex-wrap items-center justify-between gap-2 border-b border-[var(--flow-line)] bg-white px-5 py-3 sm:px-8"><div><h1 className="text-xl font-semibold tracking-tight text-[var(--flow-ink)]">{viewLabels[view]}</h1>{reviewExpiresAt && <p className="text-xs text-[var(--flow-primary)]">Acceso de revisión · Vence {reviewExpiresAt}</p>}</div><span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium ${connected ? 'bg-[#e8f6ef] text-[#16734f]' : 'bg-[#fff3dc] text-[#905913]'}`}><span className="size-1.5 rounded-full bg-current"/>{connected ? 'Instagram conectado' : 'Instagram pendiente'}</span></header><div className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 sm:px-7 sm:py-7 lg:px-8">{view !== 'overview' && subtitle && <p className="max-w-2xl text-sm leading-relaxed text-[var(--flow-muted)]">{subtitle}</p>}{children}<footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--flow-line)] py-4 text-xs text-[var(--flow-muted)] lg:hidden"><span>{email}</span><a href="https://www.smartbrew.tech/politica-de-privacidad">Política de privacidad</a></footer></div></main>
  </div>;
}
