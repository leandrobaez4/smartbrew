import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  transaction: vi.fn(),
  connection: vi.fn(),
  review: vi.fn(),
  deleteReviews: vi.fn(),
  deleteSessions: vi.fn(),
  deleteConnection: vi.fn(),
  deleteEvents: vi.fn(),
  deleteContacts: vi.fn(), deleteRuns: vi.fn(), deleteLinks: vi.fn(), deleteSegments: vi.fn(), deleteKeys: vi.fn(),
  disableMember: vi.fn(),
  guardUpsert: vi.fn(),
  guardUpdate: vi.fn(),
  receiptUpsert: vi.fn(),
  receiptUpdate: vi.fn(),
  receiptFind: vi.fn(),
  revokeSmartBrew: vi.fn(),
}));
vi.mock('./smartbrew-instagram-credential', () => ({ revokeSmartBrewInstagramCredential: m.revokeSmartBrew }));

vi.mock('@/lib/portal', () => ({
  portalDb: {
    $transaction: m.transaction,
    instagramDataDeletionReceipt: { findUnique: m.receiptFind },
  },
}));

import { getInstagramDataDeletionReceipt, removeInstagramData } from './instagram-data-removal';

const subjectId = '17841400000000000';
const issuedAt = new Date('2026-11-13T12:00:00.000Z');
const revokedAt = new Date('2026-11-13T12:00:00.999Z');
const requestHash = 'b'.repeat(64);
const confirmationCode = 'c'.repeat(64);
const context = { issuedAt, requestHash };

function tx() {
  return {
    instagramConnection: { findUnique: m.connection, deleteMany: m.deleteConnection },
    instagramAutomationEvent: { deleteMany: m.deleteEvents },
    flowContact: { deleteMany: m.deleteContacts }, flowRun: { deleteMany: m.deleteRuns }, flowTrackedLink: { deleteMany: m.deleteLinks }, flowContactSegment: { deleteMany: m.deleteSegments }, flowApiKey: { deleteMany: m.deleteKeys },
    reviewPublication: { findMany: m.review, deleteMany: m.deleteReviews },
    portalSession: { deleteMany: m.deleteSessions },
    portalMember: { updateMany: m.disableMember },
    instagramAuthorizationGuard: { upsert: m.guardUpsert, update: m.guardUpdate },
    instagramDataDeletionReceipt: { upsert: m.receiptUpsert, update: m.receiptUpdate },
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('INSTAGRAM_TOKEN_ENCRYPTION_KEY', 'a'.repeat(64));
  m.transaction.mockImplementation((callback) => callback(tx()));
  m.connection.mockImplementation(async args => args.where.metaSubjectIdHash
    ? { memberId: 'member-1', authorizedAt: new Date('2026-11-13T11:59:00Z') }
    : null);
  m.review.mockResolvedValue([{ memberId: 'member-1', authorizationStartedAt: new Date('2026-11-13T11:59:00Z') }]);
  m.deleteReviews.mockResolvedValue({ count: 1 });
  m.deleteSessions.mockResolvedValue({ count: 1 });
  m.deleteConnection.mockResolvedValue({ count: 1 });
  m.deleteEvents.mockResolvedValue({ count: 0 });
  m.deleteContacts.mockResolvedValue({ count: 0 });
  m.deleteRuns.mockResolvedValue({ count: 0 });
  m.deleteLinks.mockResolvedValue({ count: 0 });
  m.deleteSegments.mockResolvedValue({ count: 0 });
  m.deleteKeys.mockResolvedValue({ count: 0 });
  m.disableMember.mockResolvedValue({ count: 1 });
  m.guardUpsert.mockResolvedValue({ revokedAt, reason: 'delete' });
  m.guardUpdate.mockResolvedValue({});
  m.receiptUpsert.mockResolvedValue({ confirmationCode, matchedData: null, completedAt: null });
  m.receiptUpdate.mockResolvedValue({});
  m.revokeSmartBrew.mockResolvedValue(0);
});
afterEach(() => vi.unstubAllEnvs());

it('deauthorizes by app-scoped subject hash, not the professional account ID', async () => {
  expect(await removeInstagramData(subjectId, 'deauthorize', context)).toEqual({
    matched: true,
    confirmationCode: null,
    replayed: false,
  });
  expect(m.connection).toHaveBeenCalledWith({
    where: { metaSubjectIdHash: expect.stringMatching(/^[a-f0-9]{64}$/) },
    select: { memberId: true, authorizedAt: true },
  });
  expect(m.deleteSessions).toHaveBeenCalledWith({ where: { memberId: 'member-1' } });
  expect(m.deleteConnection).toHaveBeenCalledWith({
    where: {
      metaSubjectIdHash: expect.stringMatching(/^[a-f0-9]{64}$/),
      authorizedAt: { lte: revokedAt },
    },
  });
  expect(m.review).not.toHaveBeenCalled();
  expect(m.deleteReviews).not.toHaveBeenCalled();
  expect(m.disableMember).not.toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({ disabled: true }),
  }));
});

it('deletes subject-linked review data and persists a durable status receipt', async () => {
  expect(await removeInstagramData(subjectId, 'delete', context)).toEqual({
    matched: true,
    confirmationCode,
    replayed: false,
  });
  expect(m.deleteReviews).toHaveBeenCalledWith({
    where: {
      metaSubjectIdHash: expect.stringMatching(/^[a-f0-9]{64}$/),
      authorizationStartedAt: { lte: revokedAt },
    },
  });
  expect(m.disableMember).toHaveBeenCalledWith({
    where: { id: 'member-1', reviewExpiresAt: { not: null } },
    data: { disabled: true, reviewTokenHash: null, inviteHash: null },
  });
  expect(m.receiptUpdate).toHaveBeenCalledWith({
    where: { requestHash },
    data: { matchedData: true, completedAt: expect.any(Date), updatedAt: expect.any(Date) },
  });
});

it('returns the same completed result when Meta retries an identical deletion request', async () => {
  m.receiptUpsert.mockResolvedValue({
    confirmationCode,
    matchedData: true,
    completedAt: new Date('2026-11-13T12:01:00Z'),
  });
  expect(await removeInstagramData(subjectId, 'delete', context)).toEqual({
    matched: true,
    confirmationCode,
    replayed: true,
  });
  expect(m.guardUpsert).not.toHaveBeenCalled();
  expect(m.connection).not.toHaveBeenCalled();
  expect(m.deleteReviews).not.toHaveBeenCalled();
});

it('does not let an old callback remove or disable a newer authorization', async () => {
  m.connection.mockImplementation(async args => args.where.metaSubjectIdHash
    ? { id: 'newer-connection', memberId: 'member-1', authorizedAt: new Date('2026-11-13T12:02:00Z') }
    : { id: 'newer-connection' });
  m.review.mockResolvedValue([{ memberId: 'member-1', authorizationStartedAt: new Date('2026-11-13T12:02:00Z') }]);
  expect(await removeInstagramData(subjectId, 'delete', context)).toMatchObject({ matched: false });
  expect(m.deleteConnection).not.toHaveBeenCalled();
  expect(m.deleteEvents).toHaveBeenCalledWith({ where: { connectionId: 'newer-connection', authorizationAt: { lte: revokedAt } } });
  expect(m.deleteSessions).not.toHaveBeenCalled();
  expect(m.disableMember).not.toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({ disabled: true }),
  }));
});

it('removes retained events of a previous authorization without disconnecting the newly authorized account', async () => {
  m.connection.mockResolvedValue({ id: 'current-connection', memberId: 'member-1', authorizedAt: new Date('2026-11-13T12:02:00Z') });
  m.review.mockResolvedValue([]);
  m.deleteEvents.mockResolvedValue({ count: 3 });
  expect(await removeInstagramData(subjectId, 'delete', context)).toMatchObject({ matched: true });
  expect(m.deleteEvents).toHaveBeenCalledWith({ where: { connectionId: 'current-connection', authorizationAt: { lte: revokedAt } } });
  expect(m.deleteContacts).toHaveBeenCalledWith({ where: { connectionId: 'current-connection', authorizationAt: { lte: revokedAt } } });
  expect(m.deleteRuns).toHaveBeenCalledWith({ where: { connectionId: 'current-connection', authorizationAt: { lte: revokedAt } } });
  expect(m.deleteLinks).toHaveBeenCalledWith({ where: { automation: { connectionId: 'current-connection' }, authorizationAt: { lte: revokedAt } } });
  expect(m.deleteSegments).toHaveBeenCalledWith({ where: { connectionId: 'current-connection', authorizationAt: { lte: revokedAt } } });
  expect(m.deleteKeys).toHaveBeenCalledWith({ where: { connectionId: 'current-connection', authorizationAt: { lte: revokedAt } } });
  expect(m.deleteConnection).not.toHaveBeenCalled();
  expect(m.deleteSessions).not.toHaveBeenCalled();
});

it('does not invalidate a member after it completed OAuth with a different subject', async () => {
  let subjectReads = 0;
  m.connection.mockImplementation(async args => {
    if (args.where.metaSubjectIdHash) {
      subjectReads += 1;
      return subjectReads === 1
        ? { memberId: 'member-1', authorizedAt: new Date('2026-11-13T11:59:00Z') }
        : null;
    }
    return { id: 'different-subject-connection' };
  });
  m.review.mockResolvedValue([]);
  expect(await removeInstagramData(subjectId, 'delete', context)).toMatchObject({ matched: false });
  expect(m.deleteSessions).not.toHaveBeenCalled();
  expect(m.disableMember).not.toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({ disabled: true }),
  }));
});

it('removes and invalidates every legacy review access linked to the same subject', async () => {
  m.connection.mockResolvedValue(null);
  m.review.mockResolvedValue([
    { memberId: 'member-1', authorizationStartedAt: new Date('2026-11-13T11:58:00Z') },
    { memberId: 'member-2', authorizationStartedAt: new Date('2026-11-13T11:59:00Z') },
  ]);
  expect(await removeInstagramData(subjectId, 'delete', context)).toMatchObject({ matched: true });
  expect(m.deleteSessions).toHaveBeenCalledWith({ where: { memberId: 'member-1' } });
  expect(m.deleteSessions).toHaveBeenCalledWith({ where: { memberId: 'member-2' } });
  expect(m.disableMember).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'member-1', reviewExpiresAt: { not: null } } }));
  expect(m.disableMember).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'member-2', reviewExpiresAt: { not: null } } }));
});

it('remains successful when the subject has no stored data', async () => {
  m.connection.mockResolvedValue(null);
  m.review.mockResolvedValue([]);
  expect(await removeInstagramData(subjectId, 'delete', context)).toMatchObject({
    matched: false,
    confirmationCode,
  });
  expect(m.deleteSessions).not.toHaveBeenCalled();
  expect(m.deleteConnection).not.toHaveBeenCalled();
  expect(m.disableMember).not.toHaveBeenCalled();
});

it('includes the reserved SmartBrew credential in signed deletion callbacks', async () => {
  m.connection.mockResolvedValue(null);
  m.review.mockResolvedValue([]);
  m.revokeSmartBrew.mockResolvedValue(1);
  expect(await removeInstagramData(subjectId, 'delete', context)).toMatchObject({ matched: true });
  expect(m.revokeSmartBrew).toHaveBeenCalledWith(expect.anything(), expect.stringMatching(/^[a-f0-9]{64}$/), revokedAt);
  expect(m.receiptUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ matchedData: true }) }));
});

it('reads persisted status without depending on the rotatable Meta app secret', async () => {
  m.receiptFind.mockResolvedValue({ completedAt: new Date('2026-11-13T12:01:00Z') });
  expect(await getInstagramDataDeletionReceipt(confirmationCode)).toEqual({
    completedAt: new Date('2026-11-13T12:01:00Z'),
  });
  expect(m.receiptFind).toHaveBeenCalledWith({
    where: { confirmationCode },
    select: { completedAt: true },
  });
  expect(await getInstagramDataDeletionReceipt('bad')).toBeNull();
});

it('rejects callback values that cannot come from a verified Meta payload', async () => {
  await expect(removeInstagramData('../bad', 'delete', context)).rejects.toThrow('Invalid Instagram subject ID');
  await expect(removeInstagramData(subjectId, 'delete', { ...context, requestHash: 'bad' })).rejects.toThrow('Invalid callback hash');
  expect(m.transaction).not.toHaveBeenCalled();
});
