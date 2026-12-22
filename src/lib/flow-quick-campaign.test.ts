import { expect, it } from 'vitest';
import { buildQuickCampaign, type QuickCampaign } from './flow-quick-campaign';
const base: QuickCampaign = { template: 'comment-links', title: 'Campaña', mediaId: null, matching: 'smart', keyword: 'info', text: 'Mirá la oferta.', publicReply: '', links: [{ title: 'Ver oferta', url: 'https://example.test' }], opening: null, capture: null, followUp: null };
it('supports text-only replies for comments and stories and rejects blank keyword lists', () => {
  const comment = buildQuickCampaign({ ...base, links: [], keyword: 'info, precio' });
  expect(comment.drafts?.[0].graph.nodes).toEqual([{ id: 'response', type: 'message', text: base.text, next: null }]);
  const story = buildQuickCampaign({ ...base, template: 'story-links', links: [] });
  expect(story.drafts?.[0].graph.nodes[0]).toMatchObject({ type: 'message', text: base.text });
  expect(buildQuickCampaign({ ...base, keyword: ', ,', links: [] }).error).toBeTruthy();
});
it('restricts comment reply to one message; optional sequence starts only on an inbound DM', () => {
  expect(buildQuickCampaign(base).drafts?.[0].graph.nodes).toHaveLength(1);
  expect(buildQuickCampaign({ ...base, capture: { prompt: '¿Querés compartir tu email?' } }).error).toBeTruthy();
  const pair = buildQuickCampaign({ ...base, opening: { text: 'Gracias.', code: 'QUIERO-1234ABCD' }, capture: { prompt: '¿Querés compartir tu correo para esta consulta?' }, followUp: { minutes: 30, text: '¿Necesitás ayuda?' } }).drafts;
  expect(pair).toHaveLength(2);
  expect(pair?.[0].graph.nodes).toEqual([{ id: 'opening', type: 'message', text: 'Gracias.\nRespondé exactamente QUIERO-1234ABCD para continuar.', next: null }]);
  expect(pair?.[1].graph.trigger).toMatchObject({ kind: 'DM', mode: 'exact', keyword: 'quiero-1234abcd' });
  expect(pair?.[1].graph.nodes.find(n => n.id === 'choice')).toMatchObject({ yes: 'ask-email', no: 'response' });
  expect(pair?.[1].graph.nodes.find(n => n.id === 'save-email')).toMatchObject({ field: 'email' });
  expect(pair?.[1].graph.nodes.find(n => n.id === 'delay')).toMatchObject({ minutes: 30 });
});
it('supports story lead capture, follow-up and linked buttons; rejects unsupported combinations', () => {
  const story = buildQuickCampaign({ ...base, template: 'story-links', matching: 'emoji', keyword: '', capture: { prompt: '¿Querés compartir tu email?' }, followUp: { minutes: 720, text: '¿Querés que te ayudemos?' } }).drafts;
  expect(story?.[0].graph.trigger.storyReply).toBe(true);
  expect(story?.[0].graph.nodes.find(node => node.id === 'response')).toMatchObject({ urlButtons: base.links, next: 'delay' });
  expect(buildQuickCampaign({ ...base, opening: { text: 'Ok', code: 'info' } }).error).toBeTruthy();
  expect(buildQuickCampaign({ ...base, template: 'story-links', followUp: { minutes: 721, text: 'Hola' } }).error).toBeTruthy();
});

it('builds a single live private reply and disallows unsupported actions', () => {
  const config = { ...base, template: 'live-reply' as const };
  const live = buildQuickCampaign(config).drafts;
  expect(live).toHaveLength(1);
  expect(live?.[0].graph.trigger).toMatchObject({ kind: 'LIVE_COMMENT', mode: 'smart', mediaId: null, publicReply: null });
  expect(live?.[0].graph.nodes).toEqual([{ id: 'response', type: 'message', text: 'Mirá la oferta.\nVer oferta: https://example.test', next: null }]);
  expect(buildQuickCampaign({ ...config, matching: 'any', links: [] }).drafts?.[0].graph.trigger).toMatchObject({ kind: 'LIVE_COMMENT', mode: 'any', keyword: '' });
  for (const change of [
    { mediaId: '123' }, { publicReply: 'Te escribí' }, { nextPost: true },
    { opening: { text: 'Seguimos', code: 'QUIERO-1234ABCD' } },
    { capture: { prompt: 'Email' } }, { followUp: { minutes: 10, text: 'Hola' } },
    { matching: 'emoji' }, { links: [{ ...base.links[0], trackClicks: true }] },
  ]) expect(buildQuickCampaign({ ...config, ...change }).error).toBeTruthy();
});
