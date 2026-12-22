import { beforeEach, expect, it, vi } from 'vitest';
import { hashSecret } from '../../../lib/portal-crypto';

const m = vi.hoisted(() => ({
  admitted: vi.fn(), emailConfig: vi.fn(), mail: vi.fn(), findMember: vi.fn(), pendingMember: vi.fn(), activateMember: vi.fn(), upsertWorkspace: vi.fn(), upsertMembership: vi.fn(), reserve: vi.fn(), findSignup: vi.fn(),
  consume: vi.fn(), createMember: vi.fn(), createWorkspace: vi.fn(), transaction: vi.fn(), hash: vi.fn(), session: vi.fn(),
}));
vi.mock('@/lib/flow-signup-limit', () => ({ admitFlowSignup: m.admitted }));
vi.mock('@/lib/portal-email', () => ({ portalEmailConfig: m.emailConfig, sendSignupConfirmation: m.mail }));
vi.mock('@/lib/portal', () => ({
  portalDb: { portalMember: { findUnique: m.findMember, findFirst: m.pendingMember }, flowSignup: { findFirst: m.findSignup }, $executeRaw: m.reserve, $transaction: m.transaction },
  startPortalSession: m.session,
}));
vi.mock('argon2', () => ({ hash: m.hash }));
vi.mock('next/navigation', () => ({ redirect: (destination: string) => { throw new Error(`redirect:${destination}`); } }));
import { confirmSignup, inspectSignup, portalSignup } from './actions';

const token = 'a'.repeat(64);
const pending = { email: 'owner@example.com', workspaceName: 'Tienda', tokenHash: hashSecret(token), expiresAt: new Date(Date.now() + 60_000) };
const registration = (email = ' OWNER@example.com ', workspaceName = ' Tienda ') => {
  const form = new FormData();
  form.set('email', email); form.set('workspaceName', workspaceName);
  return form;
};
const confirmation = (password = 'my-strong-password') => {
  const form = new FormData();
  form.set('token', token); form.set('password', password);
  form.set('email', 'forged@example.com'); form.set('workspaceName', 'Forged');
  return form;
};

beforeEach(() => {
  vi.resetAllMocks();
  m.admitted.mockResolvedValue(true);
  m.findMember.mockResolvedValue(null);
  m.pendingMember.mockResolvedValue(null);
  m.activateMember.mockResolvedValue({ count: 1 });
  m.reserve.mockResolvedValue(1);
  m.findSignup.mockResolvedValue(pending);
  m.consume.mockResolvedValue({ count: 1 });
  m.createMember.mockResolvedValue({ id: 'member-id' });
  m.hash.mockResolvedValue('password-hash');
  m.transaction.mockImplementation(fn => fn({ flowSignup: { deleteMany: m.consume }, portalMember: { create: m.createMember, findUnique: m.findMember, updateMany: m.activateMember }, flowWorkspace: { create: m.createWorkspace, upsert: m.upsertWorkspace }, flowWorkspaceMembership: { upsert: m.upsertMembership } }));
});

it('creates only a pending registration and sends a one-time email link', async () => {
  expect(await portalSignup({ error: '' }, registration())).toEqual({ error: '', success: true });
  expect(m.reserve).toHaveBeenCalledTimes(1);
  const [email, secret, digest] = m.mail.mock.calls[0];
  expect(email).toBe('owner@example.com');
  expect(secret).toMatch(/^[a-f0-9]{64}$/);
  expect(digest).toBe(hashSecret(secret));
  expect(m.reserve.mock.calls[0]).toContain(digest);
  expect(m.reserve.mock.calls[0]).not.toContain(secret);
  expect(m.createMember).not.toHaveBeenCalled();
  expect(m.session).not.toHaveBeenCalled();
  expect(m.hash).not.toHaveBeenCalled();
});

it('returns the same public result for existing identities and sends no mail', async () => {
  m.findMember.mockResolvedValue({ id: 'existing' });
  expect(await portalSignup({ error: '' }, registration())).toEqual({ error: '', success: true });
  expect(m.mail).not.toHaveBeenCalled();
  expect(m.reserve).not.toHaveBeenCalled();
});

it('honors request limits and resend cooldown', async () => {
  m.admitted.mockResolvedValueOnce(false);
  expect((await portalSignup({ error: '' }, registration())).error).toContain('Demasiados');
  expect(m.reserve).not.toHaveBeenCalled();
  m.reserve.mockResolvedValue(0);
  expect(await portalSignup({ error: '' }, registration())).toEqual({ error: '', success: true });
  expect(m.mail).not.toHaveBeenCalled();
});

it('does not reserve or email invalid or reserved data', async () => {
  for (const form of [registration('invalid'), registration('user@review.invalid'), registration('owner@example.com', 'x')]) {
    expect((await portalSignup({ error: '' }, form)).error).toContain('correo válido');
  }
  expect(m.reserve).not.toHaveBeenCalled();
  expect(m.mail).not.toHaveBeenCalled();
});

it('reports an unconfirmed send without creating an account', async () => {
  m.mail.mockRejectedValue(new Error('provider details'));
  expect((await portalSignup({ error: '' }, registration())).error).toContain('envío');
  expect(m.createMember).not.toHaveBeenCalled();
});

it('inspecting the email link never consumes the token', async () => {
  expect(await inspectSignup('malformed')).toBe(false);
  expect(await inspectSignup(token)).toBe(true);
  expect(m.consume).not.toHaveBeenCalled();
  expect(m.session).not.toHaveBeenCalled();
});

it('consumes the token and creates the owner and their workspace in a transaction', async () => {
  await expect(confirmSignup({ error: '' }, confirmation())).rejects.toThrow('redirect:/portal/instagram');
  expect(m.consume).toHaveBeenCalledWith({ where: { email: pending.email, tokenHash: pending.tokenHash, expiresAt: { gt: expect.any(Date) } } });
  expect(m.createMember).toHaveBeenCalledWith({ data: { email: pending.email, passwordHash: 'password-hash', ownsFlowWorkspace: true }, select: { id: true } });
  expect(m.createWorkspace).toHaveBeenCalledWith({ data: { id: 'member-id', name: pending.workspaceName, memberships: { create: { memberId: 'member-id', role: 'OWNER' } } } });
  expect(m.session).toHaveBeenCalledWith('member-id');
});

it('rejects expired, replaced, or already consumed links and weak passwords', async () => {
  expect((await confirmSignup({ error: '' }, confirmation('weak'))).error).toContain('12 y 128');
  m.findSignup.mockResolvedValueOnce(null);
  expect((await confirmSignup({ error: '' }, confirmation())).error).toContain('venció');
  m.consume.mockResolvedValue({ count: 0 });
  expect((await confirmSignup({ error: '' }, confirmation())).error).toContain('venció');
  expect(m.createMember).not.toHaveBeenCalled();
  expect(m.session).not.toHaveBeenCalled();
});

it('does not establish a session if a conflicting member or workspace cannot be created', async () => {
  m.createMember.mockRejectedValue(new Error('duplicate email'));
  expect((await confirmSignup({ error: '' }, confirmation())).error).toContain('cuenta no está disponible');
  expect(m.createWorkspace).not.toHaveBeenCalled();
  expect(m.session).not.toHaveBeenCalled();
});

it('activates a previously invited owner using the confirmed email and keeps their workspace', async () => {
  m.findMember.mockResolvedValue({ id: 'invited-owner' });
  m.pendingMember.mockResolvedValue({ id: 'invited-owner' });
  expect((await portalSignup({ error: '' }, registration())).success).toBe(true);
  expect(m.mail).toHaveBeenCalledTimes(1);
  await expect(confirmSignup({ error: '' }, confirmation())).rejects.toThrow('redirect:/portal/instagram');
  expect(m.activateMember).toHaveBeenCalledWith({ where: { id: 'invited-owner', passwordHash: null, inviteHash: { not: null }, disabled: false, ownsFlowWorkspace: true, reviewExpiresAt: null }, data: { passwordHash: 'password-hash', inviteHash: null, inviteExpiresAt: null, loginAttempts: 0, loginWindowEnd: null } });
  expect(m.upsertWorkspace).toHaveBeenCalledWith({ where: { id: 'invited-owner' }, create: { id: 'invited-owner', name: pending.workspaceName }, update: {} });
  expect(m.createMember).not.toHaveBeenCalled();
  expect(m.session).toHaveBeenCalledWith('invited-owner');
});
