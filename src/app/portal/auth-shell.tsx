import { ArrowUpRight, Check, MessageCircle, MessagesSquare, ShieldCheck, Workflow } from 'lucide-react';
import { FlowBrand } from './flow-brand';

export const flowInput = 'mt-2 block min-h-12 w-full rounded-xl border border-slate-700 bg-[#10131e] px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-400/25 disabled:opacity-60';
export const flowPrimaryButton = 'inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-indigo-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-300 disabled:cursor-not-allowed disabled:opacity-60';
export const flowTextLink = 'rounded text-sm font-medium text-indigo-300 underline-offset-4 transition-colors hover:text-indigo-200 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-400';
export const flowError = 'rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm leading-relaxed text-rose-200';

const privacyUrl = 'https://www.smartbrew.tech/politica-de-privacidad';

function FlowExample() {
  return (
    <div className="relative mt-12 max-w-md rounded-3xl border border-slate-700/70 bg-[#171a28]/90 p-6 shadow-[0_25px_65px_rgba(3,6,20,.35)] sm:p-7" aria-label="Ejemplo de automatización de comentarios">
      <div className="mb-5 flex items-center gap-2 text-xs font-medium text-indigo-200"><Workflow aria-hidden="true" size={16} /> Ejemplo de automatización</div>
      <div className="space-y-2">
        <div className="flex items-center gap-3 rounded-2xl border border-slate-700 bg-[#111521] p-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-500/15 text-violet-300"><MessageCircle size={20} aria-hidden="true" /></span>
          <div className="min-w-0"><p className="text-xs text-slate-400">Comentario recibido</p><p className="mt-1 font-medium text-slate-100">“Info por favor”</p></div>
        </div>
        <div className="ml-8 h-4 border-l-2 border-dashed border-indigo-400/50" aria-hidden="true" />
        <div className="flex items-center gap-3 rounded-xl border border-indigo-400/25 bg-indigo-500/10 px-4 py-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-500/15 text-indigo-300"><Workflow size={20} aria-hidden="true" /></span>
          <div className="flex-1"><p className="text-xs text-indigo-200/80">Regla de respuesta</p><p className="mt-1 font-medium text-slate-100">Palabra clave <span className="ml-1 rounded-md bg-indigo-400/20 px-1.5 py-0.5 font-mono text-xs text-indigo-200">info</span></p></div>
          <Check size={17} className="text-emerald-300" aria-hidden="true" />
        </div>
        <div className="ml-8 h-4 border-l-2 border-dashed border-indigo-400/50" aria-hidden="true" />
        <div className="flex items-start gap-3 rounded-2xl border border-slate-700 bg-[#111521] p-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-500/10 text-emerald-300"><MessagesSquare size={20} aria-hidden="true" /></span>
          <div><p className="text-xs text-slate-400">Respuesta privada</p><p className="mt-1 text-sm leading-relaxed text-slate-200">¡Hola! Gracias por tu interés. Te enviamos la información que pediste.</p></div>
        </div>
      </div>
    </div>
  );
}

export function FlowAuthShell({ children, title, description }: { children: React.ReactNode; title: string; description: string }) {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[1600px] flex-col px-5 sm:px-10 lg:px-14 xl:px-20">
      <header className="flex min-h-24 items-center justify-between gap-4 border-b border-slate-800/90 py-5">
        <FlowBrand href="/portal/login" />
        <a className="hidden items-center gap-1.5 rounded-lg text-sm text-slate-400 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-400 sm:inline-flex" href="https://www.smartbrew.tech/">SmartBrew <ArrowUpRight size={14} aria-hidden="true" /></a>
      </header>
      <div className="grid flex-1 items-center gap-14 py-12 lg:grid-cols-[minmax(0,1fr)_minmax(400px,520px)] lg:gap-20 lg:py-16 xl:gap-28">
        <section className="order-1 lg:order-2" aria-labelledby="flow-access-title">
          <div className="mx-auto w-full max-w-lg rounded-3xl border border-slate-700/75 bg-[#191c2a] px-6 py-8 shadow-[0_18px_60px_rgba(0,0,0,.25)] sm:p-10">
            <h1 id="flow-access-title" className="text-3xl font-semibold tracking-[-.03em] text-white sm:text-4xl">{title}</h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-400">{description}</p>
            <div className="mt-7">{children}</div>
          </div>
        </section>
        <section className="order-2 border-t border-slate-800 py-8 lg:order-1 lg:border-0 lg:py-4">
          <h2 className="max-w-xl text-4xl font-semibold leading-[1.08] tracking-[-0.04em] text-slate-100 sm:text-5xl xl:text-6xl">Automatizá tus conversaciones en <span className="text-indigo-300">Instagram.</span></h2>
          <p className="mt-5 max-w-lg text-base leading-relaxed text-slate-400 sm:text-lg">Respondé mensajes y comentarios, enviá información por privado y organizá tus interacciones desde un solo lugar.</p>
          <FlowExample />
          <div className="mt-7 flex items-center gap-2.5 text-sm text-slate-400"><ShieldCheck className="shrink-0 text-indigo-300" size={18} aria-hidden="true" /> Conexión oficial con Instagram y protección de credenciales.</div>
        </section>
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/90 py-5 text-xs text-slate-400">
        <span>SmartBrew Flow</span>
        <a href={privacyUrl} className="rounded hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-400">Política de privacidad</a>
      </footer>
    </main>
  );
}
