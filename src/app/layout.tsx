import type { Metadata } from "next";
import { headers } from 'next/headers';
import { Geist, Geist_Mono } from "next/font/google";
import { absoluteSiteUrl, getSiteUrl } from "@/lib/site-url";
import MarketSelector from '@/components/MarketSelector';
import { getUsProducts } from '@/lib/us-catalog';
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: getSiteUrl(),
  title: "SmartBrew | Tecnología, gadgets y café",
  description:
    "Descubrí productos tech, gadgets y accesorios de café seleccionados por SmartBrew para mejorar tu día.",
  openGraph: {
    title: "SmartBrew | Coffee & Technology",
    description:
      "Tecnología, gadgets y accesorios de café seleccionados para tu rutina.",
    type: "website",
    url: "/",
    siteName: "SmartBrew",
    locale: "es_AR",
    images: [{ url: "/smartbrew-logo.png", alt: "SmartBrew" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "SmartBrew | Coffee & Technology",
    description: "Tecnología, gadgets y accesorios de café seleccionados para tu rutina.",
    images: ["/smartbrew-logo.png"],
  },
  alternates: { canonical: "/", ...(getUsProducts().some(product => product.published) ? { languages: { 'es-AR': '/', 'en-US': '/us' } } : {}) },
  robots: { index: true, follow: true },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = (await headers()).get('x-smartbrew-locale');
  return (
    <html
      lang={locale === 'en-US' ? 'en-US' : 'es-AR'}
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'Organization',
              name: 'SmartBrew',
              url: absoluteSiteUrl('/'),
              logo: absoluteSiteUrl('/smartbrew-logo.png'),
            }),
          }}
        />
        <MarketSelector />
        {children}
      </body>
    </html>
  );
}
