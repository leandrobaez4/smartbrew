import Link from 'next/link';
import { ArrowLeft, ArrowRight, Camera, Check, CircleAlert, ExternalLink, RefreshCw, ShieldCheck, Unplug, UserRoundPlus } from 'lucide-react';
import { hasInstagramBasicScope, hasInstagramMessagingScope, hasInstagramCommentsScope, INSTAGRAM_PUBLISH_SCOPE } from '@/lib/instagram-login';
import type { ReviewPublication } from '@prisma/client';
import { connectInstagram, connectInstagramUnified, connectInstagramReviewPublishing, refreshProfile } from './actions';
import DisconnectForm from './disconnect-form';
import ReviewPublishForm from './review-publish-form';
import { automationReadiness, card, displayDate, primaryButton, secondaryButton, type Connection } from './automation-panel';
import { SubscriptionForm } from './automation-forms';

const permissions = [
  { title: 'Perfil profesional', check: hasInstagramBasicScope },
  { title: 'Mensajes directos', check: hasInstagramMessagingScope },
  { title: 'Comentarios', check: hasInstagramCommentsScope },
];

function AuthorizationFields({ connection, configured, review = false, unified = false }: { connection: Connection | null; configured: boolean; review?: boolean; unified?: boolean }) {
  return connection && <>
    <input type="hidden" name="connectionId" value={connection.id} /><input type="hidden" name="version" value={connection.updatedAt.toISOString()} />
    <label className="flex items-start gap-2.5 rounded-xl border border-white/8 bg-[#121420] p-4 text-sm leading-relaxed text-slate-300"><input type="checkbox" name="confirm" value="yes" required disabled={!configured} className="mt-1 size-4 shrink-0 accent-indigo-500" />{unified ? 'Confirmo que voy a seleccionar esta misma cuenta de Instagram. Si la autorización se completa, revisaremos la recepción y tendré que volver a activar las automatizaciones. Los flujos se conservan.' : <>Confirmo {review ? 'cambiar la autorización' : 'volver a autorizar Instagram'} y pausar las automatizaciones. Seleccionar otra cuenta elimina las reglas y el historial anteriores.</>}</label>
  </>;
}

function AccessRemoval({ unified }: { unified: boolean }) {
  if (unified) return <details className={card}><summary className="cursor-pointer text-sm font-semibold text-slate-200">Cómo quitar también la autorización desde Meta</summary>
    <p className="text-sm leading-relaxed text-slate-400">Podés revisar y retirar la autorización desde las integraciones comerciales de tu cuenta de Meta. Al retirar el acceso, SmartBrew Flow dejará de recibir interacciones de esa cuenta.</p>
  </details>;
  return <details className={card} aria-labelledby="instagram-remove-access"><summary id="instagram-remove-access" className="cursor-pointer text-sm font-semibold text-slate-200">Cómo quitar también la autorización desde Instagram</summary>
    <p className="text-sm leading-relaxed text-slate-400">Desconectar en SmartBrew elimina la conexión, las reglas y la actividad guardada en el portal. Para retirar además el permiso que Instagram conserva para Afiliados-IG, seguí estos pasos.</p>
    <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-300"><li>Abrí Instagram y seleccioná el perfil de la cuenta que querés desconectar.</li><li>Desde tu perfil, abrí el menú ☰ y buscá Configuración y actividad. En una computadora, entrá en Más → Configuración.</li><li>Entrá en Permisos del sitio web → Apps y sitios web.</li><li>En Activas, buscá Afiliados-IG, seleccioná Eliminar y confirmá.</li></ol>
    <p className="text-sm leading-relaxed text-slate-400">Los nombres de los menús pueden variar según la versión de Instagram. Para volver a usar la conexión, tendrás que autorizarla nuevamente.</p>
    <a href="https://help.instagram.com/1144624522593085" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-300 hover:text-indigo-200">Ver ayuda de Instagram <ExternalLink className="size-3.5" /></a>
  </details>;
}

export function AccountSettings({ connection, configured, unifiedConfigured = false, now, needsReauthorization = false }: { connection: Connection | null; configured: boolean; unifiedConfigured?: boolean; now: Date; needsReauthorization?: boolean }) {
  const readiness = connection ? automationReadiness(connection, now) : null;
  const profileAuthorized = Boolean(connection && connection.expiresAt > now && hasInstagramBasicScope(connection.grantedScopes, connection.loginType));
  const unified = connection?.loginType === 'UNIFIED';
  return <div className="space-y-5 max-w-4xl">
    <section className={card} aria-labelledby="account-heading">
      <div className="flex flex-wrap items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><span className="grid size-12 shrink-0 place-items-center rounded-xl bg-fuchsia-500/10 text-pink-300"><Camera className="size-6" /></span><div className="min-w-0"><h2 id="account-heading" className="text-lg font-semibold text-white">Cuenta profesional de Instagram</h2><p className="mt-1 break-all text-sm text-slate-400">{connection ? `@${connection.username}` : 'Todavía no conectaste una cuenta.'}</p></div></div><span className={`rounded-full border px-3 py-1.5 text-xs font-medium ${profileAuthorized ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-300' : 'border-amber-500/20 bg-amber-500/10 text-amber-200'}`}>{profileAuthorized ? readiness?.authorized ? 'Autorizada' : 'Perfil autorizado' : 'Autorización pendiente'}</span></div>
      {connection && <>
        <dl className="grid gap-4 rounded-xl border border-white/8 bg-[#121420] p-4 text-sm sm:grid-cols-2"><div><dt className="text-xs text-slate-400">ID de Instagram</dt><dd className="mt-1 break-all font-medium text-slate-200">{connection.instagramId}</dd></div><div><dt className="text-xs text-slate-400">Vigencia del acceso</dt><dd className="mt-1 font-medium text-slate-200">{unified && connection.expiresAt.getUTCFullYear() >= 9999 ? 'Sin vencimiento programado' : displayDate(connection.expiresAt)}</dd></div><div><dt className="text-xs text-slate-400">Método de conexión</dt><dd className="mt-1 font-medium text-slate-200">{unified ? 'Acceso unificado de Meta' : 'Instagram Login'}</dd></div></dl>
        {connection.expiresAt <= now && <p role="alert" className="flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/7 p-3 text-sm text-amber-200"><CircleAlert className="size-5 shrink-0" />La autorización venció. Volvé a conectar Instagram.</p>}
        <div className="space-y-3"><h3 className="text-sm font-semibold text-slate-200">Permisos de automatización</h3><ul className="divide-y divide-white/7 rounded-xl border border-white/8 bg-[#121420] px-4">{permissions.map(({ title, check }) => <li key={title} className="flex items-center justify-between gap-3 py-3 text-sm"><span className="text-slate-300">{title}</span><span className={`flex items-center gap-1.5 text-xs font-medium ${check(connection.grantedScopes, connection.loginType) ? 'text-emerald-300' : 'text-amber-300'}`}>{check(connection.grantedScopes, connection.loginType) ? <><Check className="size-4" />Autorizado</> : <><CircleAlert className="size-4" />Pendiente</>}</span></li>)}</ul></div>
      </>}
      {unified && (!readiness?.authorized || needsReauthorization) && <div className="space-y-3 rounded-xl border border-[var(--flow-line)] p-4 text-sm text-[var(--flow-muted)]"><p>Tu conexión necesita una nueva autorización con Meta.</p>{unifiedConfigured ? <Link href="/portal/instagram?view=flows&flow=followers&status=reconnect" className={primaryButton}>Volver a autorizar <ArrowRight className="size-4"/></Link> : <p role="alert">Contactá al administrador para configurar el acceso unificado antes de volver a autorizar.</p>}</div>}
      {!unified && <form action={connectInstagram} className="space-y-3"><AuthorizationFields connection={connection} configured={configured}/><button disabled={!configured} className={primaryButton}><Camera className="size-4" />{connection ? 'Volver a autorizar Instagram' : 'Conectar con Instagram'}</button></form>}
      {connection && <form action={refreshProfile}><button className={secondaryButton}><RefreshCw className="size-4" />Actualizar perfil</button></form>}
      <p className="flex items-start gap-2 text-xs leading-relaxed text-slate-400"><ShieldCheck className="size-4 shrink-0 text-emerald-400" />Ingresá tu contraseña únicamente en la pantalla oficial de Instagram o Meta. La autorización se guarda cifrada en SmartBrew.</p>
    </section>
    {connection && readiness?.authorized && readiness.queueReady && <section className={card}><details className="space-y-3" open={!connection.webhookSubscribed || undefined}><summary className="cursor-pointer text-sm font-semibold text-slate-200">Recepción de mensajes y comentarios de Instagram</summary><p className="text-sm leading-relaxed text-slate-400">{connection.webhookSubscribed ? 'Actualizá la recepción para incluir los comentarios de tus transmisiones en vivo.' : 'Habilitá la recepción de interacciones de tu cuenta.'} Los mensajes en vivo requieren los permisos habilitados por Meta y se pueden responder mientras dure la transmisión.</p><SubscriptionForm connection={{ id: connection.id, version: connection.updatedAt.toISOString(), username: connection.username }} refreshLive={connection.webhookSubscribed} /></details></section>}
    {connection && <section className={card}><div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-rose-500/10 text-rose-300"><Unplug className="size-5" /></span><h2 className="text-lg font-semibold text-white">Desconectar cuenta</h2></div><p className="text-sm leading-relaxed text-slate-400">Podés eliminar del portal la conexión, sus reglas y el historial registrado.</p><DisconnectForm key={`${connection.id}:${connection.updatedAt.toISOString()}`} connectionId={connection.id} username={connection.username} version={connection.updatedAt.toISOString()} /></section>}
    <AccessRemoval unified={unified}/>
  </div>;
}

export function FollowerSetup({ connection, configured, now, isOwner, needsReauthorization = false }: { connection: Connection | null; configured: boolean; now: Date; isOwner: boolean; needsReauthorization?: boolean }) {
  const unified = connection?.loginType === 'UNIFIED';
  const prepared = Boolean(unified && connection && automationReadiness(connection, now).authorized && !needsReauthorization);
  return <div className="max-w-3xl space-y-5">
    <Link href="/portal/instagram?view=flows&category=source-follow" className="inline-flex items-center gap-2 text-sm font-medium text-[var(--flow-muted)] hover:text-[var(--flow-primary)]"><ArrowLeft size={17}/> Volver a las automatizaciones</Link>
    <section className="space-y-4 rounded-2xl border border-[var(--flow-line)] bg-white p-5 sm:p-6" aria-labelledby="followers-heading">
      <div className="flex flex-wrap items-center gap-3"><span className="grid size-12 shrink-0 place-items-center rounded-xl bg-[var(--flow-soft)] text-[var(--flow-primary)]"><UserRoundPlus size={24}/></span><div className="min-w-0 flex-1"><h2 id="followers-heading" className="text-xl font-semibold text-[var(--flow-ink)]">Dar la bienvenida a nuevos seguidores</h2><span className="mt-2 inline-flex rounded-full bg-[var(--flow-neutral)] px-2.5 py-1 text-xs font-medium text-[var(--flow-muted)]">Beta de Meta</span></div></div>
      <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><p className="flex items-center gap-2 font-semibold"><CircleAlert className="size-5 shrink-0"/> Pendiente de habilitación por Meta</p><p className="leading-relaxed">Meta ofrece los mensajes de bienvenida en acceso anticipado con la conexión unificada de Instagram. Flow todavía necesita que Meta habilite la función. Hasta entonces, no se enviarán mensajes automáticos a nuevos seguidores.</p></div>
    </section>
    <section className="space-y-4 rounded-2xl border border-[var(--flow-line)] bg-white p-5 sm:p-6" aria-labelledby="followers-connection-heading">
      <h3 id="followers-connection-heading" className="text-lg font-semibold text-[var(--flow-ink)]">{prepared ? 'Conexión preparada' : unified ? 'Revisar la autorización con Meta' : 'Preparar conexión con Meta'}</h3>
      {prepared ? <>
        <p className="flex items-start gap-2 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800"><Check className="mt-0.5 size-5 shrink-0"/><span>@{connection?.username} tiene el acceso unificado de Meta autorizado. La automatización de bienvenida sigue pendiente de habilitación.</span></p>
        {isOwner && <Link href="/portal/instagram?view=settings" className="inline-flex items-center gap-2 text-sm font-medium text-[var(--flow-primary)] hover:underline">Ver los permisos de Instagram <ArrowRight size={15}/></Link>}
      </> : <>
        <p className="text-sm leading-relaxed text-[var(--flow-muted)]">{unified ? 'Volvé a autorizar el mismo perfil profesional para recuperar el acceso unificado.' : 'Si querés adelantar la configuración para cuando la función esté disponible, podés preparar el acceso unificado de Meta. Es opcional para seguir usando las automatizaciones actuales.'}</p>
        {connection && !unified && <p className="text-sm leading-relaxed text-[var(--flow-muted)]">Elegí el perfil <strong className="text-[var(--flow-ink)]">@{connection.username}</strong> durante la autorización. Se conservarán tus flujos y tendrás que volver a activar las automatizaciones cuando finalice el cambio.</p>}
        {!isOwner ? <p className="text-sm font-medium text-[var(--flow-muted)]">Solo el propietario del espacio de trabajo puede preparar esta conexión.</p> : !configured ? <p role="alert" className="rounded-xl bg-[var(--flow-neutral)] p-4 text-sm text-[var(--flow-muted)]">El acceso unificado de Meta todavía no está configurado. Contactá al administrador para continuar.</p> : <form action={connectInstagramUnified} className="space-y-3"><AuthorizationFields connection={connection} configured={configured} unified/><button className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--flow-primary)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--flow-primary-hover)]"><Camera className="size-4"/>{unified ? 'Volver a autorizar con Meta' : 'Preparar acceso con Meta'}</button></form>}
        {isOwner && !unified && <Link href="/portal/instagram?view=settings" className="inline-flex items-center gap-2 text-sm font-medium text-[var(--flow-muted)] hover:text-[var(--flow-primary)]">Ver configuración de Instagram <ArrowRight size={15}/></Link>}
      </>}
    </section>
  </div>;
}

export function ReviewSettings({ connection, configured, now, attempt }: { connection: Connection | null; configured: boolean; now: Date; attempt: ReviewPublication | null }) {
  return <div className="max-w-3xl space-y-5">
    <section className={card} aria-labelledby="publication-heading"><h2 id="publication-heading" className="text-lg font-semibold text-white">Prueba de publicación para Meta</h2><p className="text-sm text-slate-300">Esta prueba requiere su propia autorización y publica una foto de revisión.</p><form action={connectInstagramReviewPublishing} className="space-y-3"><AuthorizationFields connection={connection} configured={configured} review /><button disabled={!configured} className={secondaryButton}>Autorizar publicación de prueba</button></form></section>
    {connection && connection.grantedScopes.includes(INSTAGRAM_PUBLISH_SCOPE) && <ReviewPublishForm key={`${connection.id}:${connection.updatedAt.toISOString()}`} connectionId={connection.id} version={connection.updatedAt.toISOString()} username={connection.username} blocked={Boolean(attempt) || connection.expiresAt <= now} />}
    {attempt && <section className={card}><h2 className="text-lg font-semibold text-white">Resultado de la prueba de publicación</h2><dl className="space-y-3 text-sm"><div><dt className="text-xs text-slate-400">Estado</dt><dd className="mt-1 font-medium text-slate-200">{attempt.status}</dd></div><div><dt className="text-xs text-slate-400">Cuenta de Instagram</dt><dd className="mt-1 break-all">{attempt.instagramId}</dd></div>{attempt.mediaId && <div><dt className="text-xs text-slate-400">ID publicado</dt><dd className="mt-1 break-all">{attempt.mediaId}</dd></div>}</dl><p className="text-sm text-slate-300">{attempt.message || 'Intento en curso o pendiente de revisión. Evitá volver a enviarlo.'}</p></section>}
  </div>;
}
