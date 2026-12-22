import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';

const m = vi.hoisted(() => ({ auth: vi.fn(), transaction: vi.fn(), member: vi.fn(), connection: vi.fn(), updateConnection: vi.fn(), countRules: vi.fn(), createRule: vi.fn(), updateRule: vi.fn(), deleteRule: vi.fn(), findEvent: vi.fn(), subscribe: vi.fn(), profile: vi.fn(), unifiedProfile: vi.fn(), inspect: vi.fn(), queue: vi.fn(), manual: vi.fn(), revalidate: vi.fn() }));
vi.mock('@/lib/flow-workspace', () => ({ requirePersonalFlowWorkspace: m.auth }));
vi.mock('@/lib/portal', () => ({ requirePortal: m.auth, portalDb: { $transaction: m.transaction } }));
vi.mock('@/lib/portal-crypto', () => ({ openToken: vi.fn(() => 'test-token') }));
vi.mock('@/lib/instagram-login', async () => ({ ...await import('../../../lib/instagram-login'), instagramProfile: m.profile }));
vi.mock('@/lib/instagram-unified-login', () => ({ unifiedInstagramProfile: m.unifiedProfile, inspectUnifiedToken: m.inspect }));
vi.mock('@/lib/instagram-messaging-api', () => ({ subscribeInstagramAutomation: m.subscribe }));
vi.mock('@/lib/queue/instagram-automation', () => ({ instagramAutomationQueueReady: m.queue }));
vi.mock('@/lib/instagram-automation', () => ({ sendManualInstagramReply: m.manual }));
vi.mock('next/cache', () => ({ revalidatePath: m.revalidate }));
import { connectInstagramAutomation, manualInstagramReply, removeInstagramAutomationRule, saveInstagramAutomationRule, setInstagramAutomationEnabled } from './automation-actions';

const version = new Date('2026-09-16T12:00:00Z');
const authorization = new Date('2026-09-16T11:59:00Z');
const scopes = ['instagram_business_basic', 'instagram_business_manage_messages', 'instagram_business_manage_comments'];
const subject = () => createHmac('sha256', Buffer.from('a'.repeat(64), 'hex')).update('instagram-subject:v1:789').digest('hex');
const connection = () => ({ id: 'connection', memberId: 'owner', instagramId: '456', metaSubjectIdHash: subject(), username: 'customer', authorizedAt: authorization, updatedAt: version, expiresAt: new Date(Date.now() + 60000), encryptedToken: 'encrypted', grantedScopes: scopes, webhookSubscribed: true, automationEnabled: false });
const form = () => { const f = new FormData(); f.set('connectionId', 'connection'); f.set('memberId', 'elsewhere'); f.set('version', version.toISOString()); return f; };
const rule = () => { const f = form(); f.set('kind', 'DM'); f.set('keyword', ' ＩＮＦＯ '); f.set('responseText', 'Gracias por escribirnos'); f.set('enabled', 'yes'); return f; };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('INSTAGRAM_WEBHOOK_APP_SECRET', 'test-secret');
  vi.stubEnv('INSTAGRAM_WEBHOOK_VERIFY_TOKEN', 'test-verify-token');
  vi.stubEnv('INSTAGRAM_TOKEN_ENCRYPTION_KEY', 'a'.repeat(64));
  m.auth.mockResolvedValue({ memberId: 'owner' }); m.member.mockResolvedValue({ count: 1 }); m.connection.mockResolvedValue(connection());
  m.queue.mockReturnValue(true); m.countRules.mockResolvedValue(1); m.updateRule.mockResolvedValue({ count: 1 }); m.deleteRule.mockResolvedValue({ count: 1 });
  m.profile.mockResolvedValue({ user_id: '456', id: '789' }); m.manual.mockResolvedValue('SENT');
  m.findEvent.mockResolvedValue({ occurredAt: new Date(), senderId: 'recipient' });
  m.transaction.mockImplementation(fn => fn({ portalMember: { updateMany: m.member }, instagramConnection: { findUnique: m.connection, update: m.updateConnection }, flowAutomation: { count: vi.fn().mockResolvedValue(0) }, instagramAutomationRule: { count: m.countRules, create: m.createRule, updateMany: m.updateRule, deleteMany: m.deleteRule }, instagramAutomationEvent: { findFirst: m.findEvent } }));
});
afterEach(() => vi.unstubAllEnvs());

it('authenticates, normalizes exact-match rules and scopes writes to the owner', async () => {
  expect((await saveInstagramAutomationRule({ message: '' }, rule())).success).toBe(true);
  expect(m.connection).toHaveBeenCalledWith({ where: { memberId: 'owner' } });
  expect(m.createRule).toHaveBeenCalledWith({ data: { connectionId: 'connection', kind: 'DM', keyword: 'info', responseText: 'Gracias por escribirnos', publicReplyText: null, enabled: true } });
});

it('rejects forged, stale and revoked connections', async () => {
  const f = rule(); f.set('connectionId', 'another_connection');
  expect((await saveInstagramAutomationRule({ message: '' }, f)).success).toBeUndefined();
  m.connection.mockResolvedValue({ ...connection(), updatedAt: new Date() });
  expect((await saveInstagramAutomationRule({ message: '' }, rule())).success).toBeUndefined();
  m.member.mockResolvedValue({ count: 0 });
  expect((await saveInstagramAutomationRule({ message: '' }, rule())).success).toBeUndefined();
  expect(m.createRule).not.toHaveBeenCalled();
});

it('rejects oversized UTF-8 reply and public response on a DM', async () => {
  const f = rule(); f.set('responseText', 'á'.repeat(500));
  expect((await saveInstagramAutomationRule({ message: '' }, f)).message).toContain('1000 bytes');
  const invalid = rule(); invalid.set('publicReplyText', 'Enviado');
  expect((await saveInstagramAutomationRule({ message: '' }, invalid)).message).toContain('comentarios');
  expect(m.transaction).not.toHaveBeenCalled();
});

it('stores comment-to-DM rules and optional public reply', async () => {
  const f = rule(); f.set('kind', 'COMMENT'); f.set('publicReplyText', 'Te escribimos');
  await saveInstagramAutomationRule({ message: '' }, f);
  expect(m.createRule).toHaveBeenCalledWith({ data: expect.objectContaining({ connectionId: 'connection', kind: 'COMMENT', publicReplyText: 'Te escribimos' }) });
});

it('only edits or deletes a rule belonging to the authorized connection and version', async () => {
  const f = rule(); f.set('ruleId', 'foreign-rule'); f.set('ruleVersion', version.toISOString()); m.updateRule.mockResolvedValue({ count: 0 });
  expect((await saveInstagramAutomationRule({ message: '' }, f)).success).toBeUndefined();
  expect(m.updateRule).toHaveBeenCalledWith({ where: { id: 'foreign-rule', connectionId: 'connection', updatedAt: version }, data: expect.anything() });
  f.set('confirm', 'yes'); m.deleteRule.mockResolvedValue({ count: 0 });
  expect((await removeInstagramAutomationRule({ message: '' }, f)).success).toBeUndefined();
  expect(m.deleteRule).toHaveBeenCalledWith({ where: { id: 'foreign-rule', connectionId: 'connection', updatedAt: version } });
});

it('requires scopes, verified account, explicit consent and queue before subscription', async () => {
  const f = form(); expect((await connectInstagramAutomation({ message: '' }, f)).success).toBeUndefined();
  f.set('confirm', 'yes'); m.connection.mockResolvedValue({ ...connection(), webhookSubscribed: false }); m.queue.mockReturnValue(false);
  expect((await connectInstagramAutomation({ message: '' }, f)).success).toBeUndefined();
  m.queue.mockReturnValue(true); m.profile.mockResolvedValueOnce({ user_id: '999', id: '789' });
  expect((await connectInstagramAutomation({ message: '' }, f)).success).toBeUndefined(); expect(m.subscribe).not.toHaveBeenCalled();
  expect((await connectInstagramAutomation({ message: '' }, f)).success).toBe(true);
  expect(m.subscribe).toHaveBeenCalledWith('test-token', '456');
  expect(m.updateConnection).toHaveBeenCalledWith({ where: { id: 'connection' }, data: { webhookSubscribed: true } });
});

it('does not persist a subscription if authorization changed while calling Meta', async () => {
  const f = form(); f.set('confirm', 'yes');
  m.connection.mockResolvedValueOnce({ ...connection(), webhookSubscribed: false }).mockResolvedValueOnce({ ...connection(), updatedAt: new Date() });
  expect((await connectInstagramAutomation({ message: '' }, f)).success).toBeUndefined();
  expect(m.subscribe).toHaveBeenCalledOnce(); expect(m.updateConnection).not.toHaveBeenCalled();
});

it('refreshes an existing subscription only when explicitly requested and preserves automation state', async () => {
  const f = form(); f.set('confirm', 'yes');
  m.connection.mockResolvedValue({ ...connection(), automationEnabled: true });
  expect((await connectInstagramAutomation({ message: '' }, f)).success).toBe(true);
  expect(m.subscribe).not.toHaveBeenCalled();
  f.set('refreshLive', 'yes');
  expect((await connectInstagramAutomation({ message: '' }, f)).success).toBe(true);
  expect(m.subscribe).toHaveBeenCalledExactlyOnceWith('test-token', '456');
  expect(m.updateConnection).toHaveBeenCalledExactlyOnceWith({ where: { id: 'connection' }, data: { webhookSubscribed: true } });
  m.subscribe.mockRejectedValueOnce(Error('Meta error'));
  expect((await connectInstagramAutomation({ message: '' }, f)).success).toBeUndefined();
  expect(m.updateConnection).toHaveBeenCalledTimes(1);
});

it('requires confirmation, an active rule and readiness for automation; permits pause regardless', async () => {
  const f = form(); f.set('enabled', 'yes');
  expect((await setInstagramAutomationEnabled({ message: '' }, f)).success).toBeUndefined();
  f.set('confirm', 'yes'); m.countRules.mockResolvedValue(0);
  expect((await setInstagramAutomationEnabled({ message: '' }, f)).message).toContain('al menos una regla');
  m.countRules.mockResolvedValue(1);
  expect((await setInstagramAutomationEnabled({ message: '' }, f)).success).toBe(true);
  m.connection.mockResolvedValue({ ...connection(), expiresAt: new Date(0), automationEnabled: true });
  f.set('enabled', 'no'); m.queue.mockReturnValue(false);
  expect((await setInstagramAutomationEnabled({ message: '' }, f)).success).toBe(true);
  expect(m.updateConnection).toHaveBeenLastCalledWith({ where: { id: 'connection' }, data: { automationEnabled: false } });
});

it('manual reply targets only an inbound event under the current authorization, with consent and valid text', async () => {
  const f = form(); f.set('eventId', 'event'); f.set('responseText', 'Te ayudo');
  expect((await manualInstagramReply({ message: '' }, f)).success).toBeUndefined();
  f.set('confirm', 'yes'); m.findEvent.mockResolvedValueOnce(null);
  expect((await manualInstagramReply({ message: '' }, f)).success).toBeUndefined(); expect(m.manual).not.toHaveBeenCalled();
  expect((await manualInstagramReply({ message: '' }, f)).success).toBe(true);
  expect(m.findEvent).toHaveBeenCalledWith({ where: { id: 'event', connectionId: 'connection', kind: 'DM', status: 'RECEIVED', authorizationAt: authorization } });
  expect(m.manual).toHaveBeenCalledWith('owner', 'event', 'Te ayudo');
});

it('checks the Unified subject and uses the official provider subscription', async () => {
  vi.stubEnv('INSTAGRAM_UNIFIED_APP_SECRET', 'test-unified-secret');
  vi.stubEnv('INSTAGRAM_UNIFIED_WEBHOOK_VERIFY_TOKEN', '');
  const unified = { ...connection(), loginType: 'UNIFIED', unifiedSubjectIdHash: subject(), grantedScopes: ['instagram_basic','instagram_manage_messages','instagram_manage_comments'], webhookSubscribed: false };
  m.connection.mockResolvedValue(unified);
  m.unifiedProfile.mockResolvedValue({ user_id: '456', id: '456' });
  m.inspect.mockResolvedValue({ subjectId: '999', grantedScopes: unified.grantedScopes, expiresAt: unified.expiresAt });
  const f = form(); f.set('confirm', 'yes');
  expect((await connectInstagramAutomation({ message: '' }, f)).success).toBeUndefined();
  expect(m.subscribe).not.toHaveBeenCalled(); expect(m.unifiedProfile).not.toHaveBeenCalled();
  vi.stubEnv('INSTAGRAM_UNIFIED_WEBHOOK_VERIFY_TOKEN', 'test-unified-verify-token');
  expect((await connectInstagramAutomation({ message: '' }, f)).success).toBeUndefined();
  expect(m.subscribe).not.toHaveBeenCalled();
  m.inspect.mockResolvedValue({ subjectId: '789', grantedScopes: unified.grantedScopes, expiresAt: unified.expiresAt });
  expect((await connectInstagramAutomation({ message: '' }, f)).success).toBe(true);
  expect(m.subscribe).toHaveBeenCalledExactlyOnceWith('test-token', '456', 'UNIFIED');
  expect(m.profile).not.toHaveBeenCalled();
});
