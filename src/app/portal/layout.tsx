export const metadata = {
  title: 'SmartBrew Flow | Automatizaciones de Instagram',
  description: 'Conectá tu cuenta profesional de Instagram y administrá tus mensajes, comentarios y automatizaciones desde SmartBrew Flow.',
  robots: { index: false, follow: false },
  referrer: 'no-referrer' as const,
};

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-[#10131e] font-sans text-slate-100 [color-scheme:dark]">{children}</div>;
}
