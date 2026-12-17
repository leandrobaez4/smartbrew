import type { Metadata } from 'next';
import Link from 'next/link';
import { getUsProducts } from '@/lib/us-catalog';

export function generateMetadata(): Metadata { return {
  title: 'SmartBrew US | Coffee & technology',
  description: 'Explore a curated preview of coffee, tech and everyday products for the United States.',
  alternates: { canonical: '/us', languages: { 'en-US': '/us', 'es-AR': '/' } },
  openGraph: { title: 'SmartBrew US | Coffee & technology', description: 'Coffee and technology, selected for your everyday.', url: '/us', locale: 'en_US' },
  robots: { index: getUsProducts().some(product => product.published), follow: true },
}; }

export default function UsHome() {
  const liveCount = getUsProducts().filter(product => product.published).length;
  return <main className="us-page">
    <header className="us-header"><Link href="/us" className="brand"><strong>Smart</strong>Brew</Link><Link href="/us/products">Products</Link></header>
    <section className="us-hero">
      <p className="section-kicker">SmartBrew · United States</p>
      <h1>Coffee and technology for everyday life.</h1>
      <p>Explore a small, thoughtful selection of products for your daily routine.</p>
      <Link className="button button-primary" href="/us/products">Explore US products</Link>
      {!liveCount && <p className="us-preview">Preview only. Products and checkout are not available yet.</p>}
    </section>
    <footer className="us-footer">SmartBrew · United States preview</footer>
  </main>;
}
