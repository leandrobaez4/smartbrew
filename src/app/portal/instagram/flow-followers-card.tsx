import Link from 'next/link';
import { ArrowRight, UserRoundPlus } from 'lucide-react';

export function FlowFollowersCard() {
  return <article className="flex min-w-0 flex-col gap-3 rounded-2xl border border-[var(--flow-line)] bg-white p-5">
    <div className="flex items-center justify-between gap-2">
      <span className="grid size-11 place-items-center rounded-xl bg-[var(--flow-neutral)] text-[var(--flow-muted)]"><UserRoundPlus size={21}/></span>
      <span className="rounded-full bg-[var(--flow-neutral)] px-2.5 py-1 text-xs font-medium text-[var(--flow-muted)]">Beta de Meta</span>
    </div>
    <h3 className="font-semibold text-[var(--flow-ink)]">Dar la bienvenida a nuevos seguidores</h3>
    <p className="grow text-sm leading-relaxed text-[var(--flow-muted)]">Prepará tu cuenta para saludar por mensaje privado a quienes empiecen a seguirte, cuando Meta habilite esta función.</p>
    <Link href="/portal/instagram?view=flows&flow=followers" className="inline-flex items-center gap-2 self-start rounded-lg text-sm font-semibold text-[var(--flow-primary)] hover:underline">Ver configuración <ArrowRight size={15}/></Link>
  </article>;
}
