import { Download, ExternalLink, Package, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { card, secondaryButton } from './automation-panel';
import { FlowApiKeysPanel } from './api-key-panel';

const exportResources = [
  ['contacts', 'Contactos'],
  ['catalog', 'Catálogo'],
  ['analytics', 'Actividad'],
];

export function IntegrationsPanel({ canExport, connected }: { canExport: boolean; connected: boolean }) {
  return <div className="grid gap-5 lg:grid-cols-2">
    <section className={`${card} lg:col-span-2`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="rounded-xl bg-indigo-500/15 p-3 text-indigo-300"><ShieldCheck size={24}/></span>
          <div><h2 className="text-lg font-semibold">Instagram</h2><p className="text-sm text-slate-400">Tu canal de mensajes y comentarios</p></div>
        </div>
        <span className="flex items-center gap-2 rounded-full border border-white/10 px-3 py-1.5 text-sm"><span className={`size-2 rounded-full ${connected ? 'bg-emerald-500' : 'bg-amber-500'}`}/>{connected ? 'Conectado' : 'Conexión pendiente'}</span>
      </div>
    </section>
    <section className={card}>
      <div className="flex items-center gap-3"><span className="rounded-xl bg-indigo-500/15 p-3 text-indigo-300"><Package size={24}/></span><h2 className="text-lg font-semibold">Catálogo de tu tienda</h2></div>
      <p className="text-sm text-slate-400">Administrá los productos que querés compartir por Instagram.</p>
      <Link href="/portal/instagram?view=catalog" className={secondaryButton}>Abrir catálogo <ExternalLink size={16}/></Link>
    </section>
    <section className={card}>
      <div className="flex items-center gap-3"><span className="rounded-xl bg-emerald-500/15 p-3 text-emerald-300"><Download size={24}/></span><h2 className="text-lg font-semibold">Exportar datos</h2></div>
      <p className="text-sm text-slate-400">Descargá datos del espacio para trabajar en Google Sheets o en tu CRM.</p>
      {canExport && connected ? <div className="flex flex-wrap gap-2">{exportResources.map(([type, label]) => <a key={type} className={secondaryButton} href={`/api/flow/export?type=${type}`}><Download size={15}/>{label}</a>)}</div> : <p className="text-sm text-slate-500">Disponible con una cuenta conectada y acceso de administración.</p>}
    </section>
    {canExport && <FlowApiKeysPanel/>}
  </div>;
}
