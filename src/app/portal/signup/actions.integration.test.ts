import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashSecret } from '../../../lib/portal-crypto';

const testUrl = process.env.FLOW_SIGNUP_TEST_DATABASE_URL;
const m = vi.hoisted(() => ({ mail: vi.fn(), session: vi.fn() }));
vi.mock('@/lib/portal', async () => {
  const { PrismaClient } = await import('@prisma/client');
  return { portalDb: new PrismaClient({ datasourceUrl: process.env.FLOW_SIGNUP_TEST_DATABASE_URL || 'postgresql://unused@127.0.0.1:1/unused_test' }), startPortalSession: m.session };
});
vi.mock('@/lib/flow-signup-limit', () => ({ admitFlowSignup: vi.fn(async () => true) }));
vi.mock('@/lib/portal-email', () => ({ portalEmailConfig: vi.fn(), sendSignupConfirmation: m.mail }));
vi.mock('next/navigation', () => ({ redirect: (destination: string) => { throw new Error(`redirect:${destination}`); } }));
import { portalDb } from '@/lib/portal';
import { confirmSignup, inspectSignup, portalSignup } from './actions';

const signupForm = (email: string, workspaceName: string) => {
  const form = new FormData();
  form.set('email', email); form.set('workspaceName', workspaceName);
  return form;
};
const confirmationForm = (token: string, password: string) => {
  const form = new FormData();
  form.set('token', token); form.set('password', password);
  form.set('email', 'unapproved@example.invalid'); form.set('workspaceName', 'Unapproved');
  return form;
};

describe.skipIf(!testUrl)('Public signup using disposable PostgreSQL', () => {
  const suffix = randomUUID();
  const email = `signup-${suffix}@example.invalid`;
  const alreadyRegistered = `signup-existing-${suffix}@example.invalid`;
  const raceConflict = `signup-race-${suffix}@example.invalid`;
  const invitedEmail = `signup-invited-${suffix}@example.invalid`;
  const verifiedEmail = `signup-verified-${suffix}@example.invalid`;
  const reviewEmail = `signup-review-${suffix}@example.invalid`;
  const disabledEmail = `signup-disabled-${suffix}@example.invalid`;
  const emails = [email, alreadyRegistered, raceConflict, invitedEmail, verifiedEmail, reviewEmail, disabledEmail];
  const safeDb = () => testUrl && ['127.0.0.1', 'localhost'].includes(new URL(testUrl).hostname) && new URL(testUrl).pathname.endsWith('_test');
  beforeAll(() => { if (!safeDb()) throw Error('Use a disposable local _test database'); });
  beforeEach(() => { m.mail.mockClear(); m.session.mockClear(); });
  afterAll(async () => {
    if (safeDb()) {
      await portalDb.flowSignup.deleteMany({ where: { email: { in: emails } } });
      await portalDb.portalMember.deleteMany({ where: { email: { in: emails } } });
    }
    await portalDb.$disconnect();
  });

  it('serializes concurrent reservations and confirmations, binds email to token, rejects replay and protects existing accounts', async () => {
    const initial = { error: '' };
    const registration = () => signupForm(` ${email.toUpperCase()} `, ' Tienda de prueba ');
    const submissions = await Promise.all(Array.from({ length: 4 }, () => portalSignup(initial, registration())));
    expect(submissions.every(x => x.success)).toBe(true);
    expect(m.mail).toHaveBeenCalledTimes(1);
    expect(await portalDb.portalMember.count({ where: { email } })).toBe(0);
    const first = m.mail.mock.calls[0][1] as string;
    const pending = await portalDb.flowSignup.findUniqueOrThrow({ where: { email } });
    expect(pending.workspaceName).toBe('Tienda de prueba');
    expect(pending.tokenHash).toBe(hashSecret(first));
    expect(await inspectSignup(first)).toBe(true);
    await portalSignup(initial, registration());
    expect(m.mail).toHaveBeenCalledTimes(1);

    // After cooldown, one fresh token replaces the old one, even with retries.
    await portalDb.flowSignup.update({ where: { email }, data: { requestedAt: new Date(Date.now() - 61_000) } });
    await Promise.all([portalSignup(initial, registration()), portalSignup(initial, registration())]);
    expect(m.mail).toHaveBeenCalledTimes(2);
    const token = m.mail.mock.calls[1][1] as string;
    expect(token).not.toBe(first);
    expect(await inspectSignup(first)).toBe(false);
    expect((await confirmSignup(initial, confirmationForm(first, 'Synthetic-First-Password'))).error).toContain('venció');
    expect(await inspectSignup(token)).toBe(true);

    const password = ' Synthetic-Strong-Password ';
    const confirms = await Promise.allSettled([confirmSignup(initial, confirmationForm(token, password)), confirmSignup(initial, confirmationForm(token, password))]);
    expect(confirms.filter(x => x.status === 'rejected')).toEqual([{ status: 'rejected', reason: expect.objectContaining({ message: 'redirect:/portal/instagram' }) }]);
    expect(confirms.filter(x => x.status === 'fulfilled')).toEqual([{ status: 'fulfilled', value: { error: expect.stringContaining('venció') } }]);
    expect(m.session).toHaveBeenCalledTimes(1);
    const member = await portalDb.portalMember.findUniqueOrThrow({ where: { email }, include: { ownedFlowWorkspace: { include: { memberships: true } } } });
    expect(member.ownsFlowWorkspace).toBe(true);
    expect(member.passwordHash).not.toBe(password);
    expect(await argon2.verify(member.passwordHash!, password)).toBe(true);
    expect(member.ownedFlowWorkspace).toMatchObject({ id: member.id, name: pending.workspaceName, memberships: [{ memberId: member.id, role: 'OWNER' }] });
    expect(m.session).toHaveBeenCalledWith(member.id);
    expect(await portalDb.flowSignup.count({ where: { email } })).toBe(0);
    expect(await inspectSignup(token)).toBe(false);
    expect((await confirmSignup(initial, confirmationForm(token, 'Different-Password'))).error).toContain('venció');
    expect(await portalDb.portalMember.count({ where: { email } })).toBe(1);

    const originalHash = await argon2.hash('Original-account-password');
    await portalDb.portalMember.create({ data: { email: alreadyRegistered, passwordHash: originalHash, disabled: true } });
    expect(await portalSignup(initial, signupForm(alreadyRegistered, 'Overwrite'))).toEqual({ error: '', success: true });
    expect(m.mail).toHaveBeenCalledTimes(2);
    expect(await portalDb.flowSignup.count({ where: { email: alreadyRegistered } })).toBe(0);
    expect(await portalDb.portalMember.findUniqueOrThrow({ where: { email: alreadyRegistered } })).toMatchObject({ passwordHash: originalHash, disabled: true });

    // An account created by another access path after signup reservation wins.
    await portalSignup(initial, signupForm(raceConflict, 'Conflicting name'));
    const raceToken = m.mail.mock.calls[2][1] as string;
    const original = await portalDb.portalMember.create({ data: { email: raceConflict, passwordHash: originalHash } });
    expect((await confirmSignup(initial, confirmationForm(raceToken, 'Must-not-overwrite-password'))).error).toContain('cuenta no está disponible');
    expect(await portalDb.portalMember.findUniqueOrThrow({ where: { email: raceConflict } })).toMatchObject({ id: original.id, passwordHash: originalHash });
    expect(await portalDb.flowWorkspace.count({ where: { id: original.id } })).toBe(0);
    expect(m.session).toHaveBeenCalledTimes(1);
  }, 20_000);

  it('activates an unclaimed legacy identity by verified email without changing its existing workspace', async () => {
    const initial = { error: '' };
    const inviteHash = hashSecret('old-invite-' + suffix);
    const expires = new Date(Date.now() + 60_000);
    const existing = await portalDb.portalMember.create({ data: {
      email: invitedEmail, inviteHash, inviteExpiresAt: expires,
      ownsFlowWorkspace: true, ownedFlowWorkspace: { create: { name: 'Established workspace' } },
    } });
    await portalDb.flowWorkspaceMembership.create({ data: { workspaceId: existing.id, memberId: existing.id, role: 'OWNER' } });
    const oldWorkspace = await portalDb.flowWorkspace.findUniqueOrThrow({ where: { id: existing.id }, include: { memberships: true } });
    expect(await portalSignup(initial, signupForm(invitedEmail, 'New workspace name'))).toEqual({ error: '', success: true });
    expect(m.mail).toHaveBeenCalledTimes(1);
    const token = m.mail.mock.calls[0][1] as string;
    expect(await inspectSignup(token)).toBe(true);
    const password = 'Synthetic-account-password';
    await expect(confirmSignup(initial, confirmationForm(token, password))).rejects.toThrow('redirect:/portal/instagram');
    const activated = await portalDb.portalMember.findUniqueOrThrow({ where: { email: invitedEmail } });
    expect(activated).toMatchObject({ id: existing.id, inviteHash: null, inviteExpiresAt: null, disabled: false, ownsFlowWorkspace: true });
    expect(await argon2.verify(activated.passwordHash!, password)).toBe(true);
    expect(await portalDb.flowWorkspace.findUniqueOrThrow({ where: { id: existing.id }, include: { memberships: true } })).toEqual(oldWorkspace);
    expect(await portalDb.flowSignup.count({ where: { email: invitedEmail } })).toBe(0);
    expect(await inspectSignup(token)).toBe(false);
    expect(m.session).toHaveBeenCalledExactlyOnceWith(existing.id);

    const verified = await portalDb.portalMember.create({ data: { email: verifiedEmail, passwordHash: await argon2.hash('Existing-account-password'), inviteHash: hashSecret('verified-invite-' + suffix), inviteExpiresAt: expires } });
    const review = await portalDb.portalMember.create({ data: { email: reviewEmail, reviewTokenHash: hashSecret('review-' + suffix), reviewExpiresAt: expires, inviteHash: hashSecret('review-invite-' + suffix), inviteExpiresAt: expires } });
    const disabled = await portalDb.portalMember.create({ data: { email: disabledEmail, disabled: true, inviteHash: hashSecret('disabled-invite-' + suffix), inviteExpiresAt: expires } });
    for (const member of [verified, review, disabled]) {
      expect(await portalSignup(initial, signupForm(member.email, 'Must not activate'))).toEqual({ error: '', success: true });
      expect(await portalDb.portalMember.findUniqueOrThrow({ where: { email: member.email } })).toEqual(member);
      expect(await portalDb.flowSignup.count({ where: { email: member.email } })).toBe(0);
    }
    expect(m.mail).toHaveBeenCalledTimes(1);
    expect(m.session).toHaveBeenCalledTimes(1);
  }, 20_000);
});
