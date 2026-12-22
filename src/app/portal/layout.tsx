import './instagram/dashboard-theme.css';

export const metadata = {
  title: 'SmartBrew Flow | Automatizaciones de Instagram',
  description: 'Conectá tu cuenta profesional de Instagram y administrá tus mensajes, comentarios y automatizaciones desde SmartBrew Flow.',
  robots: { index: false, follow: false },
  referrer: 'no-referrer' as const,
};

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return <div className="flow-portal min-h-screen bg-[#f4f3e8] font-sans text-[#070b0c] [color-scheme:light]">{children}</div>;
}
