import { UserRoundPlus } from 'lucide-react';

export function FlowFollowersCard() {
  return <article className="flex min-w-0 flex-col gap-3 rounded-2xl border border-[var(--flow-line)] bg-white p-5">
    <div className="flex items-center justify-between gap-2">
      <span className="grid size-11 place-items-center rounded-xl bg-[var(--flow-neutral)] text-[var(--flow-muted)]"><UserRoundPlus size={21}/></span>
      <span className="rounded-full bg-[var(--flow-neutral)] px-2.5 py-1 text-xs font-medium text-[var(--flow-muted)]">Beta de Meta</span>
    </div>
    <h3 className="font-semibold text-[var(--flow-ink)]">Dar la bienvenida a nuevos seguidores</h3>
    <p className="grow text-sm leading-relaxed text-[var(--flow-muted)]">Meta ofrece esta función en acceso anticipado, con incorporación unificada de Instagram. La conexión estándar de Flow todavía no la admite.</p>
    <span className="self-start text-sm font-medium text-[var(--flow-muted)]">Pendiente de habilitación por Meta</span>
  </article>;
}
