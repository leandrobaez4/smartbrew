'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function MarketSelector() {
  const pathname = usePathname();
  if (pathname.startsWith('/admin') || pathname.startsWith('/portal')) return null;
  const us = pathname === '/us' || pathname.startsWith('/us/');
  const choose = (market: 'US' | 'AR') => {
    document.cookie = `smartbrew-market=${market}; Path=/; Max-Age=31536000; SameSite=Lax`;
  };

  return <nav className="market-selector" aria-label="Choose your country / Elegí tu país">
    <span>Region</span>
    <Link href="/us" prefetch={false} aria-current={us ? 'page' : undefined} onClick={() => choose('US')}>United States</Link>
    <span aria-hidden="true">/</span>
    <Link href="/" prefetch={false} aria-current={!us ? 'page' : undefined} onClick={() => choose('AR')}>Argentina</Link>
  </nav>;
}
