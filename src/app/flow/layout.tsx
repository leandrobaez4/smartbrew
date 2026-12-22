import type { Metadata } from 'next';

const description = 'Automatizá mensajes y comentarios de Instagram, configurá tus respuestas y seguí la actividad de tu negocio en SmartBrew Flow.';

export const metadata: Metadata = {
  metadataBase: new URL('https://flow.smartbrew.tech'),
  title: 'SmartBrew Flow | Automatización de Instagram',
  description,
  alternates: { canonical: '/' },
  robots: { index: true, follow: true },
  openGraph: {
    title: 'SmartBrew Flow | Automatización de Instagram',
    description,
    type: 'website',
    url: '/',
    siteName: 'SmartBrew Flow',
    locale: 'es_AR',
  },
  twitter: {
    card: 'summary',
    title: 'SmartBrew Flow | Automatización de Instagram',
    description,
  },
};

export default function FlowSiteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
