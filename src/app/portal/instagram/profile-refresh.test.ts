import { beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ profile: vi.fn(), unifiedProfile: vi.fn(), inspect: vi.fn(), find: vi.fn(), update: vi.fn() }));
vi.mock('@/lib/portal', () => ({ portalDb: { instagramConnection: { findUnique: m.find, updateMany: m.update } } }));
vi.mock('@/lib/flow-workspace', () => ({ requirePersonalFlowWorkspace: vi.fn(async () => ({ memberId: 'owner' })) }));
vi.mock('@/lib/portal-crypto', () => ({ openToken: vi.fn(() => 'token') }));
vi.mock('@/lib/instagram-login', () => ({ instagramProfile: m.profile }));
vi.mock('@/lib/instagram-unified-login', () => ({ unifiedInstagramProfile: m.unifiedProfile, inspectUnifiedToken: m.inspect }));
vi.mock('../../../lib/instagram-signed-request', () => ({ instagramSubjectHash: (id: string) => `hash-${id}` }));
vi.mock('next/navigation', () => ({ redirect: (url: string) => { throw Error(`redirect:${url}`); } }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/headers', () => ({ headers: vi.fn() }));
import { refreshProfile } from './actions';

const expiresAt = new Date('9999-12-31T23:59:59.999Z');
const existing = { id: 'connection', memberId: 'owner', instagramId: '456', encryptedToken: 'encrypted', loginType: 'UNIFIED', metaSubjectIdHash: 'hash-legacy-subject', unifiedSubjectIdHash: 'hash-new-subject', expiresAt, grantedScopes: ['instagram_basic', 'instagram_manage_messages', 'instagram_manage_comments'] };
beforeEach(() => {
  vi.resetAllMocks();
  m.find.mockResolvedValue(existing);
  m.unifiedProfile.mockResolvedValue({ id: '456', user_id: '456', username: 'profile' });
  m.inspect.mockResolvedValue({ subjectId: 'new-subject', expiresAt, grantedScopes: existing.grantedScopes });
  m.update.mockResolvedValue({ count: 1 });
});

it('refreshes Unified profile without calling legacy API or changing legacy subject', async () => {
  await expect(refreshProfile()).rejects.toThrow('status=refreshed');
  expect(m.profile).not.toHaveBeenCalled();
  expect(m.unifiedProfile).toHaveBeenCalledWith('token', '456');
  expect(m.update).toHaveBeenCalledWith({ where: { memberId: 'owner', id: 'connection', encryptedToken: 'encrypted', loginType: 'UNIFIED' }, data: { username: 'profile', metaSubjectIdHash: 'hash-legacy-subject', expiresAt, grantedScopes: existing.grantedScopes } });
});

it('rejects a Unified token for another subject', async () => {
  m.inspect.mockResolvedValue({ subjectId: 'another-subject' });
  await expect(refreshProfile()).rejects.toThrow('status=reconnect');
  expect(m.update).not.toHaveBeenCalled();
});

it('continues verifying Instagram Login by the legacy subject and account', async () => {
  m.find.mockResolvedValue({ ...existing, loginType: 'INSTAGRAM' });
  m.profile.mockResolvedValue({ id: 'legacy-subject', user_id: '456', username: 'legacy' });
  await expect(refreshProfile()).rejects.toThrow('status=refreshed');
  expect(m.inspect).not.toHaveBeenCalled();
  expect(m.unifiedProfile).not.toHaveBeenCalled();
  expect(m.update).toHaveBeenCalledWith({ where: { memberId: 'owner', id: 'connection', encryptedToken: 'encrypted', loginType: 'INSTAGRAM' }, data: { username: 'legacy', metaSubjectIdHash: 'hash-legacy-subject' } });
});
