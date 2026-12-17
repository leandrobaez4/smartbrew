import type { Metadata } from 'next';
import Link from 'next/link';
import { getUsProducts } from '@/lib/us-catalog';

export function generateMetadata(): Metadata { return {
  title: 'US products | SmartBrew',
  description: 'Browse SmartBrew products selected for the United States. Check current pricing and availability in our store.',
  alternates: { canonical: '/us/products', languages: { 'en-US': '/us/products', 'es-AR': '/productos' } },
  openGraph: { title: 'US products | SmartBrew', description: 'Coffee and technology selected for the United States.', url: '/us/products', locale: 'en_US' },
  robots: { index: getUsProducts().some(product => product.published), follow: true },
}; }

export default function UsProducts() {
  const products = getUsProducts();
  return <main className="us-page">
    <header className="us-header"><Link href="/us" className="brand"><strong>Smart</strong>Brew</Link><Link href="/us">Home</Link></header>
    <section className="us-catalog">
      <p className="section-kicker">United States selection</p>
      <h1>Products for your routine.</h1>
      <p className="catalog-intro">This is a preview of our US selection. Published items link to their exact product page in the SmartBrew shop. Check current price and delivery there.</p>
      <div className="product-grid">
        {products.map(product => <article className="product-card" key={product.slug}>
          <div className="product-body">
            <p className="product-category">{product.published ? 'Available in store' : 'Example · not for sale'}</p>
            <h2>{product.title}</h2>
            <p className="product-summary">{product.description}</p>
            {product.published && product.shopifyProductUrl
              ? <a className="product-link" href={product.shopifyProductUrl} rel="noopener noreferrer">See price in store ↗</a>
              : <span className="product-link" aria-disabled="true">Coming soon</span>}
          </div>
        </article>)}
      </div>
    </section>
    <footer className="us-footer">Prices, availability and delivery are confirmed in the store before purchase.</footer>
  </main>;
}
