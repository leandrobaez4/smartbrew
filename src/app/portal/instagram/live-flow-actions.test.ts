import { beforeEach, expect, it, vi } from 'vitest';
import { newFlowGraph } from '../../../lib/flow-engine-graph';

const m = vi.hoisted(() => ({
  context: vi.fn(), authorize: vi.fn(), transaction: vi.fn(), connection: vi.fn(),
  count: vi.fn(), create: vi.fn(), update: vi.fn(), aggregate: vi.fn(), version: vi.fn(),
}));
vi.mock('@/lib/portal', () => ({ portalDb: { $transaction: m.transaction } }));
vi.mock('@/lib/flow-workspace', () => ({ requireFlowWorkspace: m.context, authorizeFlowWorkspace: m.authorize, FLOW_WORKSPACE_MANAGERS: ['OWNER', 'ADMIN', 'EDITOR'] }));
vi.mock('@/lib/flow-engine-graph', async () => await import('../../../lib/flow-engine-graph'));
vi.mock('@/lib/flow-quick-campaign', async () => await import('../../../lib/flow-quick-campaign'));
vi.mock('@/lib/instagram-login', async () => await import('../../../lib/instagram-login'));
vi.mock('@/lib/flow-organization', () => ({ cancelPendingAutomationRuns: vi.fn(), hasPendingNextPost: vi.fn(async () => false), setAutomationArchived: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
import { saveFlow } from './flows-actions';
import { saveQuickCampaign } from './quick-campaign-actions';

const scopes = ['instagram_business_basic', 'instagram_business_manage_messages', 'instagram_business_manage_comments'];
function form(operation: 'draft' | 'publish', guided: boolean) {
  const data = new FormData();
  data.set('workspaceId', 'owner');
  data.set('connectionId', 'connection');
  data.set('operation', operation);
  data.set('title', 'Responder durante un vivo');
  data.set('graph', JSON.stringify(newFlowGraph('LIVE_COMMENT')));
  if (guided) data.set('campaign', JSON.stringify({ template: 'live-reply', title: 'Responder durante un vivo', mediaId: null, matching: 'any', keyword: '', text: '¡Gracias por escribir!', publicReply: '', links: [], opening: null, capture: null, followUp: null }));
  return data;
}
beforeEach(() => {
  vi.resetAllMocks();
  m.context.mockResolvedValue({ ownerId: 'owner', workspaceId: 'owner', canManage: true, review: false });
  m.authorize.mockResolvedValue(true);
  m.connection.mockResolvedValue({ id: 'connection', grantedScopes: ['instagram_business_basic'] });
  m.count.mockResolvedValue(0);
  m.create.mockResolvedValue({ id: 'flow', updatedAt: new Date() });
  m.update.mockResolvedValue({ id: 'flow', updatedAt: new Date() });
  m.aggregate.mockResolvedValue({ _max: { number: 0 } });
  m.version.mockResolvedValue({ id: 'version' });
  m.transaction.mockImplementation(fn => fn({
    instagramConnection: { findFirst: m.connection },
    flowAutomation: { count: m.count, create: m.create, update: m.update },
    flowVersion: { aggregate: m.aggregate, create: m.version },
  }));
});
for (const [name, save, guided] of [['guided', saveQuickCampaign, true], ['advanced', saveFlow, false]] as const) {
  it(`requires Instagram message and comment permissions to publish a ${name} live response`, async () => {
    const rejected = await save(form('publish', guided));
    expect(rejected.ok).toBe(false);
    expect(rejected.message).toContain('Actualizá la autorización');
    expect(m.create).not.toHaveBeenCalled();
    expect((await save(form('draft', guided))).ok).toBe(true);
    expect(m.version).not.toHaveBeenCalled();
    m.connection.mockResolvedValue({ id: 'connection', grantedScopes: scopes });
    expect((await save(form('publish', guided))).ok).toBe(true);
    expect(m.version).toHaveBeenCalledTimes(1);
  });
}
