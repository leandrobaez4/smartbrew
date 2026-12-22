'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { portalDb, endPortalSession } from '@/lib/portal';
import { hashSecret, randomSecret, openToken } from '@/lib/portal-crypto';
import { authorizationUrl, instagramProfile, INSTAGRAM_OAUTH_STATE_TTL_MS } from '@/lib/instagram-login';
import { inspectUnifiedToken, unifiedAuthorizationUrl, unifiedInstagramProfile } from '@/lib/instagram-unified-login';
import { instagramPortalOriginForHost } from '../../../lib/instagram-portal-origin';
import { requirePersonalFlowWorkspace } from '@/lib/flow-workspace';
import { instagramSubjectHash } from '../../../lib/instagram-signed-request';

async function beginInstagramAuthorization(reviewPublishing: boolean, form: FormData, unified = false) {
  const session = await requirePersonalFlowWorkspace();
  if (unified && session.member.reviewExpiresAt) redirect('/portal/instagram?view=settings&status=configuration');
  if (reviewPublishing && (!session.member.reviewExpiresAt || !session.member.reviewTokenHash)) {
    redirect('/portal/instagram?status=configuration');
  }
  const authorizationReturn = unified ? '/portal/instagram?view=flows&flow=followers&status=' : '/portal/instagram?status=';
  const state = unified ? `ul-${randomSecret()}` : randomSecret();
  let url: string;
  try {
    const origin = instagramPortalOriginForHost((await headers()).get('host'));
    if (!origin) throw new Error('Invalid portal origin');
    url = unified ? unifiedAuthorizationUrl(state, origin) : authorizationUrl(state, reviewPublishing, origin);
  } catch { redirect(`${authorizationReturn}configuration`); }
  const started = await portalDb.$transaction(async tx => {
    const active = await tx.portalMember.updateMany({ where: { id: session.memberId, disabled: false, ownsFlowWorkspace: true, OR: [{ reviewExpiresAt: null }, { reviewExpiresAt: { gt: new Date() }, reviewTokenHash: { not: null } }] }, data: { loginAttempts: { increment: 0 } } });
    if (!active.count) return false;
    const current = await tx.instagramConnection.findUnique({ where: { memberId: session.memberId }, select: { id: true, updatedAt: true, loginType: true } });
    if (!unified && current?.loginType === 'UNIFIED') return false;
    if (current && (form.get('confirm') !== 'yes' || form.get('connectionId') !== current.id || form.get('version') !== current.updatedAt.toISOString())) return false;
    if (!current && form.get('connectionId')) return false;
    const updated = await tx.portalSession.updateMany({ where: { tokenHash: session.tokenHash, memberId: session.memberId, expiresAt: { gt: new Date() } }, data: { oauthStateHash: hashSecret(state), oauthExpiresAt: new Date(Date.now() + INSTAGRAM_OAUTH_STATE_TTL_MS) } });
    if (!unified && current && updated.count) await tx.instagramConnection.update({ where: { id: current.id }, data: { automationEnabled: false } });
    return Boolean(updated.count);
  });
  if (!started) redirect(`${authorizationReturn}authorization_changed`);
  redirect(url);
}

export async function connectInstagram(form: FormData) {
  return beginInstagramAuthorization(false, form);
}

export async function connectInstagramUnified(form: FormData) {
  return beginInstagramAuthorization(false, form, true);
}

export async function connectInstagramReviewPublishing(form: FormData) {
  return beginInstagramAuthorization(true, form);
}

export async function refreshProfile() {
  const session = await requirePersonalFlowWorkspace();
  const connection = await portalDb.instagramConnection.findUnique({ where: { memberId: session.memberId } });
  if (!connection || connection.expiresAt <= new Date()) redirect('/portal/instagram?status=reconnect');
  try {
    const token = openToken(connection.encryptedToken, session.memberId);
    const unified = connection.loginType === 'UNIFIED';
    const profile = unified ? await unifiedInstagramProfile(token, connection.instagramId) : await instagramProfile(token);
    if (profile.user_id !== connection.instagramId) throw new Error('Account mismatch');
    let metaSubjectIdHash = connection.metaSubjectIdHash;
    let expiresAt = connection.expiresAt;
    let grantedScopes = connection.grantedScopes;
    if (unified) {
      const inspection = await inspectUnifiedToken(token);
      if (!connection.unifiedSubjectIdHash || connection.unifiedSubjectIdHash !== instagramSubjectHash(inspection.subjectId)) throw new Error('Subject mismatch');
      expiresAt = inspection.expiresAt;
      grantedScopes = inspection.grantedScopes;
    } else {
      const subject = instagramSubjectHash(profile.id);
      if (metaSubjectIdHash && metaSubjectIdHash !== subject) throw new Error('Subject mismatch');
      metaSubjectIdHash = subject;
    }
    await portalDb.instagramConnection.updateMany({ where: { memberId: session.memberId, id: connection.id, encryptedToken: connection.encryptedToken, loginType: connection.loginType }, data: { username: profile.username, metaSubjectIdHash, ...(unified ? { expiresAt, grantedScopes } : {}) } });
  } catch { redirect('/portal/instagram?status=reconnect'); }
  redirect('/portal/instagram?status=refreshed');
}

export async function disconnectInstagram(_state: { error: string }, form: FormData) {
  const session = await requirePersonalFlowWorkspace();
  if (form.get('confirm') !== 'yes') return { error: 'Confirmá que querés eliminar la conexión guardada.' };
  const connectionId = String(form.get('connectionId') || '');
  const version = new Date(String(form.get('version') || ''));
  if (!connectionId || connectionId.length > 128 || !Number.isFinite(version.getTime())) return { error: 'Actualizá la página antes de desconectar.' };
  // Local disconnection only; does not revoke Meta permissions shared with the live bot.
  try {
    const result = await portalDb.$transaction(async tx => {
      // Same lock order as OAuth completion: member, sessions, connection.
      const active = await tx.portalMember.updateMany({ where: { id: session.memberId, disabled: false, ownsFlowWorkspace: true }, data: { disabled: false } });
      if (!active.count) throw new Error('Inactive member');
      const current = await tx.instagramConnection.findUnique({ where: { memberId: session.memberId }, select: { id: true, updatedAt: true } });
      if (!current) return 'absent';
      if (current.id !== connectionId || current.updatedAt.getTime() !== version.getTime()) return 'changed';
      await tx.portalSession.updateMany({ where: { memberId: session.memberId }, data: { oauthStateHash: null, oauthExpiresAt: null } });
      const removed = await tx.instagramConnection.deleteMany({ where: { memberId: session.memberId, id: connectionId, updatedAt: version } });
      if (!removed.count) throw new Error('Connection changed');
      return 'removed';
    });
    if (result === 'changed') return { error: 'La conexión cambió desde que abriste esta página. Recargá y confirmá la cuenta nuevamente.' };
  } catch { return { error: 'No pudimos completar la desconexión. No se confirmó ningún cambio; intentá nuevamente.' }; }
  revalidatePath('/admin/instagram');
  revalidatePath('/portal/instagram');
  redirect('/portal/instagram?status=disconnected');
}

export async function logoutPortal() {
  await endPortalSession();
  redirect('/portal/login');
}
