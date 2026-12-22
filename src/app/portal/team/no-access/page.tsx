import Link from 'next/link';
import { requirePortal } from '@/lib/portal';
import { getFlowWorkspaceContext } from '@/lib/flow-workspace';
import { redirect } from 'next/navigation';
import { logoutPortal } from '../../instagram/actions';
import { FlowAuthShell, flowPrimaryButton, flowTextLink } from '../../auth-shell';

export default async function NoWorkspaceAccess() {
  const session = await requirePortal();
  if (await getFlowWorkspaceContext(session)) redirect('/portal/instagram');
  return <FlowAuthShell title="Acceso pendiente" description="Tu cuenta todavía no tiene acceso a un espacio de trabajo. Pedí una invitación al responsable del negocio.">
    <form action={logoutPortal}><button className={flowPrimaryButton}>Cerrar sesión</button></form>
    <Link href="/portal/login" className={`${flowTextLink} mt-5 inline-block`}>Ir al inicio de sesión</Link>
  </FlowAuthShell>;
}
