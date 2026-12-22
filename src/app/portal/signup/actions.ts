'use server';

import * as argon2 from 'argon2';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { portalDb, startPortalSession } from '@/lib/portal';
import { hashSecret, randomSecret } from '../../../lib/portal-crypto';
import { portalEmailConfig, sendSignupConfirmation } from '@/lib/portal-email';
import { admitFlowSignup } from '@/lib/flow-signup-limit';

const signupSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254).refine(email => !email.endsWith('@review.invalid')),
  workspaceName: z.string().trim().min(2).max(80),
});
const tokenPattern = /^[a-f0-9]{64}$/;
const confirmationTTL = 30 * 60_000;
const resendDelay = 60_000;
const invalidConfirmation = { error: 'El enlace venció, ya se utilizó o la cuenta no está disponible. Solicitá un enlace nuevo o iniciá sesión.' };
const accepted = { error: '', success: true };
const limited = { error: 'Demasiados intentos. Esperá unos minutos antes de intentar nuevamente.' };
const pendingOwner = { passwordHash: null, inviteHash: { not: null }, disabled: false, ownsFlowWorkspace: true, reviewExpiresAt: null } as const;

type SignupState = { error: string; success?: boolean };

export async function portalSignup(_state: SignupState, form: FormData): Promise<SignupState> {
  const parsed = signupSchema.safeParse({ email: form.get('email'), workspaceName: form.get('workspaceName') });
  if (!parsed.success) return { error: 'Ingresá un correo válido y un nombre de negocio de entre 2 y 80 caracteres.' };
  const { email, workspaceName } = parsed.data;
  try {
    portalEmailConfig();
    if (!await admitFlowSignup()) return limited;
    // A pending legacy owner can prove ownership through the public email
    // flow as well. Established, disabled and review identities stay protected.
    const existing = await portalDb.portalMember.findUnique({ where: { email }, select: { id: true } });
    if (existing && !await portalDb.portalMember.findFirst({ where: { id: existing.id, ...pendingOwner }, select: { id: true } })) return accepted;
    const token = randomSecret();
    const tokenHash = hashSecret(token);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + confirmationTTL);
    const cooldown = new Date(now.getTime() - resendDelay);
    // Serialize repeat submissions for the same email. Do not store a
    // password or create an authenticated identity until the link is used.
    const reserved = await portalDb.$executeRaw`
      INSERT INTO "FlowSignup" ("email", "workspaceName", "tokenHash", "expiresAt", "requestedAt")
      VALUES (${email}, ${workspaceName}, ${tokenHash}, ${expiresAt}::timestamptz AT TIME ZONE 'UTC', ${now}::timestamptz AT TIME ZONE 'UTC')
      ON CONFLICT ("email") DO UPDATE SET
        "workspaceName" = EXCLUDED."workspaceName", "tokenHash" = EXCLUDED."tokenHash",
        "expiresAt" = EXCLUDED."expiresAt", "requestedAt" = EXCLUDED."requestedAt"
      WHERE "FlowSignup"."requestedAt" <= (${cooldown}::timestamptz AT TIME ZONE 'UTC')
    `;
    if (reserved === 1) await sendSignupConfirmation(email, token, tokenHash);
    return accepted;
  } catch {
    return { error: 'No pudimos confirmar el envío del correo. Intentá nuevamente en un minuto.' };
  }
}

export async function inspectSignup(token: string) {
  if (typeof token !== 'string' || !tokenPattern.test(token)) return false;
  return Boolean(await portalDb.flowSignup.findFirst({
    where: { tokenHash: hashSecret(token), expiresAt: { gt: new Date() } },
    select: { email: true },
  }));
}

export async function confirmSignup(_state: { error: string }, form: FormData) {
  const token = form.get('token');
  const password = form.get('password');
  if (typeof token !== 'string' || !tokenPattern.test(token)) return invalidConfirmation;
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) return { error: 'Elegí una contraseña de entre 12 y 128 caracteres.' };
  const tokenHash = hashSecret(token);
  let memberId: string;
  try {
    const signup = await portalDb.flowSignup.findFirst({ where: { tokenHash, expiresAt: { gt: new Date() } } });
    if (!signup) return invalidConfirmation;
    if (!await admitFlowSignup()) return limited;
    const passwordHash = await argon2.hash(password);
    memberId = await portalDb.$transaction(async tx => {
      const consumed = await tx.flowSignup.deleteMany({ where: { email: signup.email, tokenHash, expiresAt: { gt: new Date() } } });
      if (consumed.count !== 1) throw new Error('Signup consumed');
      const existing = await tx.portalMember.findUnique({ where: { email: signup.email }, select: { id: true } });
      if (existing) {
        const activated = await tx.portalMember.updateMany({
          where: { id: existing.id, ...pendingOwner },
          data: { passwordHash, inviteHash: null, inviteExpiresAt: null, loginAttempts: 0, loginWindowEnd: null },
        });
        if (activated.count !== 1) throw new Error('Account already exists');
        await tx.flowWorkspace.upsert({ where: { id: existing.id }, create: { id: existing.id, name: signup.workspaceName }, update: {} });
        await tx.flowWorkspaceMembership.upsert({
          where: { workspaceId_memberId: { workspaceId: existing.id, memberId: existing.id } },
          create: { workspaceId: existing.id, memberId: existing.id, role: 'OWNER' }, update: {},
        });
        return existing.id;
      }
      const member = await tx.portalMember.create({ data: { email: signup.email, passwordHash, ownsFlowWorkspace: true }, select: { id: true } });
      await tx.flowWorkspace.create({ data: {
        id: member.id,
        name: signup.workspaceName,
        memberships: { create: { memberId: member.id, role: 'OWNER' } },
      } });
      return member.id;
    });
  } catch { return invalidConfirmation; }
  try {
    await startPortalSession(memberId);
  } catch {
    return { error: 'Tu cuenta está creada. Iniciá sesión con tu correo y contraseña.' };
  }
  redirect('/portal/instagram');
}
