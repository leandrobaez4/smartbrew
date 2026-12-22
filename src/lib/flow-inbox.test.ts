import { beforeEach, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({ authorize: vi.fn(), send: vi.fn(),
  tx: { flowContact: { findFirst: vi.fn(), updateMany: vi.fn() }, flowInboxMessage: { findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn(), updateMany: vi.fn() }, flowRun: { findMany: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn() }, instagramAutomationEvent: { findFirst: vi.fn(), updateMany: vi.fn() } },
}));
vi.mock('./portal', () => ({ portalDb: { ...mock.tx, $transaction: (fn: (tx: typeof mock.tx) => unknown) => fn(mock.tx) } }));
vi.mock('./flow-workspace', () => ({ authorizeFlowWorkspace: mock.authorize, FLOW_WORKSPACE_AGENTS: ['OWNER', 'ADMIN', 'AGENT'] }));
vi.mock('./portal-crypto', () => ({ openToken: vi.fn((token: string, ownerId: string) => `${token}:${ownerId}`) }));
vi.mock('./instagram-messaging-api', () => ({ sendInstagramMessage: mock.send, InstagramMessagingError: Error }));
import type { FlowWorkspaceContext } from './flow-workspace';
import { sendFlowInboxReply } from './flow-inbox';

const context = { ownerId: 'owner-A', actorId: 'agent-A', workspaceId: 'owner-A', role: 'AGENT' } as FlowWorkspaceContext;
const input = { connectionId: 'conn-A', contactId: 'contact-A', requestId: 'a'.repeat(32), text: 'hola' };
const contactFixture = () => ({ id: 'contact-A', connectionId: 'conn-A', instagramScopedId: '123', authorizationAt: new Date(Date.now() - 100000), lastInboundAt: new Date(Date.now() - 1000), automationPaused: true,
  connection: { ownerId: 'owner-A', memberId: 'owner-A', authorizedAt: new Date(Date.now() - 100000), expiresAt: new Date(Date.now() + 10000), webhookSubscribed: true,
    grantedScopes: ['instagram_business_basic', 'instagram_business_manage_messages', 'instagram_business_manage_comments'], encryptedToken: 'cipher', instagramId: '456', loginType: 'INSTAGRAM' } });

beforeEach(() => {
  vi.resetAllMocks();
  const contact = contactFixture();
  contact.connection.authorizedAt = contact.authorizationAt;
  mock.authorize.mockResolvedValue(true);
  mock.tx.flowContact.findFirst.mockResolvedValue(contact);
  mock.tx.flowInboxMessage.findUnique.mockResolvedValue(null);
  mock.tx.flowInboxMessage.findFirst.mockResolvedValue(null);
  mock.tx.flowRun.findMany.mockResolvedValue([]);
  mock.tx.flowRun.findFirst.mockResolvedValue(null);
  mock.tx.instagramAutomationEvent.findFirst.mockResolvedValue(null);
  mock.tx.flowInboxMessage.create.mockResolvedValue({ id: 'message-1' });
  mock.send.mockResolvedValue({ messageId: 'meta-1' });
});

it('uses the credential owner, locks the CRM rows and never accepts a duplicate form id', async () => {
  expect(await sendFlowInboxReply(context, input)).toBe('SENT');
  expect(mock.authorize).toHaveBeenCalledWith(mock.tx, context, ['OWNER', 'ADMIN', 'AGENT']);
  expect(mock.tx.flowContact.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'contact-A', connectionId: 'conn-A', connection: { memberId: 'owner-A' } } }));
  expect(mock.tx.flowContact.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ automationPaused: true }) }));
  expect(mock.send).toHaveBeenCalledWith('cipher:owner-A', '456', { id: '123' }, input.text, undefined, undefined, 'INSTAGRAM');
  mock.tx.flowInboxMessage.findUnique.mockResolvedValue({ id: 'message-1' });
  expect(await sendFlowInboxReply(context, input)).toBe('UNAVAILABLE');
  expect(mock.send).toHaveBeenCalledTimes(1);
});

it('blocks revoked role and active flow step', async () => {
  mock.authorize.mockResolvedValue(false);
  expect(await sendFlowInboxReply(context, input)).toBe('UNAVAILABLE');
  expect(mock.tx.flowContact.findFirst).not.toHaveBeenCalled();
  mock.authorize.mockResolvedValue(true);
  mock.tx.flowRun.findFirst.mockResolvedValue({ id: 'processing' });
  expect(await sendFlowInboxReply(context, input)).toBe('UNAVAILABLE');
  expect(mock.send).not.toHaveBeenCalled();
});

it('revalidates membership immediately before sending', async () => {
  mock.authorize.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  expect(await sendFlowInboxReply(context, input)).toBe('UNAVAILABLE');
  expect(mock.tx.flowInboxMessage.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'SKIPPED', metaMessageId: undefined } }));
  expect(mock.send).not.toHaveBeenCalled();
});

it('uses Unified messaging only when the current contact connection owns the same provider scopes', async () => {
  const contact = contactFixture();
  contact.connection.authorizedAt = contact.authorizationAt;
  contact.connection.loginType = 'UNIFIED';
  contact.connection.grantedScopes = ['instagram_basic', 'instagram_manage_messages', 'instagram_manage_comments'];
  mock.tx.flowContact.findFirst.mockResolvedValue(contact);
  expect(await sendFlowInboxReply(context, input)).toBe('SENT');
  expect(mock.send).toHaveBeenCalledExactlyOnceWith('cipher:owner-A', '456', { id: '123' }, input.text, undefined, undefined, 'UNIFIED');
});
