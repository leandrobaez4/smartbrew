import { expect, it, vi } from 'vitest';
vi.mock('./portal', () => ({ portalDb: {} }));
import { chooseFlow, matchesFlowTrigger } from './flow-engine';
import { newFlowGraph, type FlowGraph } from './flow-engine-graph';
const flow = (name: string, trigger: Partial<FlowGraph['trigger']>) => ({ name, graph: { ...newFlowGraph(), trigger: { ...newFlowGraph().trigger, ...trigger } } });
const event = { kind: 'DM' as const, mediaId: '1234', text: 'Info por favor' };

it('selects story-only trigger over generic fallback independent of creation order', () => {
  const generic = flow('gen', { mode: 'any' });
  const story = flow('story', { mode: 'any', storyReply: true });
  const specific = flow('specific', { mode: 'any', storyReply: true, mediaId: '1234' });
  const keyword = flow('keyword', { mode: 'smart', storyReply: true, keyword: 'info' });
  expect(chooseFlow([generic, story], event)?.name).toBe('story');
  expect(chooseFlow([story, generic], event)?.name).toBe('story');
  expect(chooseFlow([generic, story, keyword], event)?.name).toBe('keyword');
  expect(chooseFlow([generic, story, keyword, specific], event)?.name).toBe('specific');
  expect(chooseFlow([generic, story, keyword, specific], { ...event, mediaId: null })?.name).toBe('gen');
});
it('matches emoji-only story replies and a list of configured terms without matching metadata', () => {
  const emoji = flow('emoji', { mode: 'emoji', storyReply: true });
  expect(matchesFlowTrigger(emoji.graph.trigger, { ...event, text: '🔥' })).toBe(true);
  expect(matchesFlowTrigger(emoji.graph.trigger, { ...event, text: '🔥', mediaId: null })).toBe(false);
  expect(matchesFlowTrigger(emoji.graph.trigger, { ...event, text: 'me gusta 🔥' })).toBe(false);
  const words = flow('multi', { mode: 'smart', storyReply: true, keyword: 'info,🔥' });
  expect(matchesFlowTrigger(words.graph.trigger, { ...event, text: '🔥' })).toBe(true);
  expect(matchesFlowTrigger(words.graph.trigger, event)).toBe(true);
  expect(matchesFlowTrigger(words.graph.trigger, { ...event, text: null })).toBe(false);
});

it('does not match an unbound next-post trigger or an unrelated specific publication', () => {
  const next = flow('next', { kind: 'COMMENT', nextPost: true, mode: 'any' });
  const comment = { kind: 'COMMENT' as const, text: 'info', mediaId: '1234' };
  expect(matchesFlowTrigger(next.graph.trigger, comment)).toBe(false);
  expect(matchesFlowTrigger({ ...next.graph.trigger, nextPost: false, mediaId: '5678' }, comment)).toBe(false);
  expect(matchesFlowTrigger({ ...next.graph.trigger, nextPost: false, mediaId: '1234' }, comment)).toBe(true);
});
