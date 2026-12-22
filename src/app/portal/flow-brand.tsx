import Link from 'next/link';
import { Workflow } from 'lucide-react';

export function FlowBrand({ href = '/portal/instagram', compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="inline-flex w-fit shrink-0 items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#086b73]" aria-label="SmartBrew Flow">
      <span className={`grid ${compact ? 'size-9' : 'size-11'} place-items-center rounded-xl bg-[#19e3ec] text-[#070b0c] shadow-[0_6px_18px_rgba(25,227,236,.22)]`}>
        <Workflow size={compact ? 20 : 24} strokeWidth={2.2} aria-hidden="true" />
      </span>
      <span className={`${compact ? 'text-lg' : 'text-xl'} font-semibold tracking-tight text-[#070b0c]`}>SmartBrew <span className="text-[#086b73]">Flow</span></span>
    </Link>
  );
}
