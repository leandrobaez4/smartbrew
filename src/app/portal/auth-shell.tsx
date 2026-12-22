import { ArrowUpRight, Check, MessageCircle, MessagesSquare, ShieldCheck, Workflow } from 'lucide-react';
import { FlowBrand } from './flow-brand';

export const flowInput = 'mt-2 block min-h-12 w-full rounded-xl border border-[#78918e] bg-white px-4 py-3 text-sm text-[#070b0c] placeholder:text-[#526264] focus:border-[#086b73] focus:outline-none focus:ring-2 focus:ring-[#086b73]/20 disabled:opacity-60';
export const flowPrimaryButton = 'inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#086b73] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#07565e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#086b73] disabled:cursor-not-allowed disabled:opacity-60';
export const flowTextLink = 'rounded text-sm font-medium text-[#086b73] underline-offset-4 transition-colors hover:text-[#07565e] hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#086b73]';
export const flowError = 'rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm leading-relaxed text-rose-800';

const privacyUrl = 'https://www.smartbrew.tech/politica-de-privacidad';

function FlowExample() {
  return (
    <div className="relative mt-12 max-w-md rounded-3xl border border-[#dce5e3] bg-white p-6 shadow-[0_25px_65px_rgba(7,11,12,.08)] sm:p-7" aria-label="Ejemplo de automatización de comentarios">
      <div className="mb-5 flex items-center gap-2 text-xs font-medium text-[#086b73]"><Workflow aria-hidden="true" size={16} /> Ejemplo de automatización</div>
      <div className="space-y-2">
        <div className="flex items-center gap-3 rounded-2xl border border-[#c8d9d6] bg-[#f8faf7] p-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-[#d7a873] bg-[#f6ebdc] text-[#79502b]"><MessageCircle size={20} aria-hidden="true" /></span>
          <div className="min-w-0"><p className="text-xs text-[#526264]">Comentario recibido</p><p className="mt-1 font-medium text-[#070b0c]">“Info por favor”</p></div>
        </div>
        <div className="ml-8 h-4 border-l-2 border-dashed border-[#86c5c8]" aria-hidden="true" />
        <div className="flex items-center gap-3 rounded-xl border border-[#b7e6e8] bg-[#f1fafa] px-4 py-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e5f8f8] text-[#086b73]"><Workflow size={20} aria-hidden="true" /></span>
          <div className="flex-1"><p className="text-xs text-[#086b73]">Regla de respuesta</p><p className="mt-1 font-medium text-[#070b0c]">Palabra clave <span className="ml-1 rounded-md bg-[#e5f8f8] px-1.5 py-0.5 font-mono text-xs text-[#086b73]">info</span></p></div>
          <Check size={17} className="text-[#1b694f]" aria-hidden="true" />
        </div>
        <div className="ml-8 h-4 border-l-2 border-dashed border-[#86c5c8]" aria-hidden="true" />
        <div className="flex items-start gap-3 rounded-2xl border border-[#c8d9d6] bg-[#f8faf7] p-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e2f6eb] text-[#1b694f]"><MessagesSquare size={20} aria-hidden="true" /></span>
          <div><p className="text-xs text-[#526264]">Respuesta privada</p><p className="mt-1 text-sm leading-relaxed text-[#293b3c]">¡Hola! Gracias por tu interés. Te enviamos la información que pediste.</p></div>
        </div>
      </div>
    </div>
  );
}

export function FlowAuthShell({ children, title, description }: { children: React.ReactNode; title: string; description: string }) {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[1600px] flex-col px-5 sm:px-10 lg:px-14 xl:px-20">
      <header className="flex min-h-24 items-center justify-between gap-4 border-b border-[#dce5e3] py-5">
        <FlowBrand href="/portal/login" />
        <a className="inline-flex items-center gap-1.5 rounded-lg text-sm text-[#526264] transition-colors hover:text-[#070b0c] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#086b73]" href="https://flow.smartbrew.tech/">Sitio de Flow <ArrowUpRight size={14} aria-hidden="true" /></a>
      </header>
      <div className="grid flex-1 items-center gap-14 py-12 lg:grid-cols-[minmax(0,1fr)_minmax(400px,520px)] lg:gap-20 lg:py-16 xl:gap-28">
        <section className="order-1 lg:order-2" aria-labelledby="flow-access-title">
          <div className="mx-auto w-full max-w-lg rounded-3xl border border-[#dce5e3] bg-white px-6 py-8 shadow-[0_18px_60px_rgba(7,11,12,.08)] sm:p-10">
            <h1 id="flow-access-title" className="text-3xl font-semibold tracking-[-.03em] text-[#070b0c] sm:text-4xl">{title}</h1>
            <p className="mt-3 text-sm leading-relaxed text-[#526264]">{description}</p>
            <div className="mt-7">{children}</div>
          </div>
        </section>
        <section className="order-2 border-t border-[#dce5e3] py-8 lg:order-1 lg:border-0 lg:py-4">
          <h2 className="max-w-xl text-4xl font-semibold leading-[1.08] tracking-[-0.04em] text-[#070b0c] sm:text-5xl xl:text-6xl">Automatizá tus conversaciones en <span className="text-[#086b73]">Instagram.</span></h2>
          <p className="mt-5 max-w-lg text-base leading-relaxed text-[#526264] sm:text-lg">Respondé mensajes y comentarios, enviá información por privado y organizá tus interacciones desde un solo lugar.</p>
          <FlowExample />
          <div className="mt-7 flex items-center gap-2.5 text-sm text-[#526264]"><ShieldCheck className="shrink-0 text-[#086b73]" size={18} aria-hidden="true" /> Conexión oficial con Instagram y protección de credenciales.</div>
        </section>
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#dce5e3] py-5 text-xs text-[#526264]">
        <span>SmartBrew Flow</span>
        <a href={privacyUrl} className="rounded hover:text-[#070b0c] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#086b73]">Política de privacidad</a>
      </footer>
    </main>
  );
}
