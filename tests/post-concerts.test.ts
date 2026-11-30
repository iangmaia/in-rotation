import { test } from 'node:test';
import assert from 'node:assert/strict';
import { looksLikeShow, postConcertsSource } from '../server/sources/post-concerts.ts';
import type { ConcertItem, PostItem } from '../shared/types.ts';
import { context, fakeFetch, json } from './support.ts';

function post(id: string, text: string): PostItem {
  return { id, source: 'bluesky', kind: 'post', at: '2026-11-29T10:00:00.000Z', url: `https://bsky.app/post/${id}`, author: { name: 'Okay Records', handle: 'okay.bsky.social', avatar: null }, text, media: [], link: null };
}

function claudeReply(body: unknown, stopReason = 'end_turn') {
  return json({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text: typeof body === 'string' ? body : JSON.stringify(body) }], stop_reason: stopReason, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 } });
}

test('looksLikeShow needs a date and a show word', () => {
  assert.equal(looksLikeShow('Lisbon, 12 Dec — tickets on sale Friday'), true);
  assert.equal(looksLikeShow('Ao vivo no Circo Voador, 14 de março. Ingressos já!'), true);
  assert.equal(looksLikeShow('Live at Paradiso on 2027-01-15'), true);
  assert.equal(looksLikeShow('Tour dates: 03/02 Berlin, 05/02 Paris'), true);
  assert.equal(looksLikeShow('New single out now'), false);
  assert.equal(looksLikeShow('Out in March.'), false);
  assert.equal(looksLikeShow('Recorded on 12 Dec 1965 at Van Gelder Studio'), false, 'a date alone is not a show');
});

test('shows found in posts become concert suggestions, and posts are checked once', async () => {
  const posts = [post('p1', 'Lisbon, 12 Dec at Musicbox — tickets on sale Friday'), post('p2', 'New single out now')];
  const bodies: unknown[] = [];
  const { fetch, calls } = fakeFetch({
    'api.anthropic.com/v1/messages': (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return claudeReply({ shows: [{ postId: 'p1', artists: ['Okay Band'], title: 'Okay Band', date: '2026-12-12', time: '21:30', venue: 'Musicbox', city: 'Lisbon' }] });
    },
  });
  const ctx = { ...context({ timezone: 'Europe/Lisbon' }, fetch, { ANTHROPIC_API_KEY: 'sk-test' }), recentPosts: async () => posts };
  const result = await postConcertsSource.run(ctx);
  assert.deepEqual(result.errors, []);
  const [show] = result.items as ConcertItem[];
  assert.deepEqual(show, {
    id: 'post-concerts:p1:2026-12-12', source: 'post-concerts', kind: 'concert', at: '2026-12-12T21:30:00.000Z', startsAt: '2026-12-12T21:30:00.000Z', allDay: false,
    url: 'https://bsky.app/post/p1', title: 'Okay Band', artists: ['Okay Band'], venue: 'Musicbox', city: 'Lisbon', origin: 'From a post',
  });
  const request = bodies[0] as { model: string; fallbacks: unknown; output_config: { effort: string; format: { type: string } }; messages: { content: string }[] };
  assert.equal(request.model, 'claude-opus-5-5');
  assert.equal(request.fallbacks, 'default');
  assert.equal(request.output_config.format.type, 'json_schema');
  assert.equal(request.output_config.effort, 'low');
  assert.ok(request.messages[0].content.includes('Musicbox'));
  assert.ok(!request.messages[0].content.includes('New single out now'), 'only posts that look like shows are sent');
  assert.equal(new Headers(calls[0].init?.headers).get('anthropic-beta'), 'server-side-fallback-2026-07-01');
  const headers = new Headers(calls[0].init?.headers);
  assert.ok([headers.get('x-api-key'), headers.get('authorization')].some(value => value?.includes('sk-test')), 'the API key is sent');

  const unsaved = await postConcertsSource.run(ctx);
  assert.equal(calls.length, 2, 'posts are only marked checked after their shows are saved');
  await unsaved.afterSave?.();
  const again = await postConcertsSource.run(ctx);
  assert.equal(calls.length, 2, 'a checked post is never sent again');
  assert.deepEqual(again.items, []);
});

test('ANTHROPIC_MODEL picks another model', async () => {
  const bodies: { model: string }[] = [];
  const { fetch } = fakeFetch({ 'api.anthropic.com': (_url: string, init?: RequestInit) => { bodies.push(JSON.parse(String(init?.body))); return claudeReply({ shows: [] }); } });
  const ctx = { ...context({}, fetch, { ANTHROPIC_API_KEY: 'k', ANTHROPIC_MODEL: 'claude-haiku-5-5' } as never), recentPosts: async () => [post('p1', 'Live in Porto, 3 Jan. Tickets out now')] };
  await postConcertsSource.run(ctx);
  assert.equal(bodies[0].model, 'claude-haiku-5-5');
});

test('a date-only show is all day, and past or unknown posts are dropped', async () => {
  const { fetch } = fakeFetch({ 'api.anthropic.com': () => claudeReply({ shows: [
    { postId: 'p1', artists: [], title: 'Record Fair', date: '2026-12-20', time: null, venue: null, city: 'Porto' },
    { postId: 'p1', artists: ['Old'], title: 'Old', date: '2026-01-01', time: '20:00', venue: null, city: null },
    { postId: 'nope', artists: ['Ghost'], title: 'Ghost', date: '2026-12-21', time: null, venue: null, city: null },
  ] }) });
  const ctx = { ...context({}, fetch, { ANTHROPIC_API_KEY: 'k' }), recentPosts: async () => [post('p1', 'Record fair, 20 Dec. Live DJs, tickets at the door')] };
  const items = (await postConcertsSource.run(ctx)).items as ConcertItem[];
  assert.deepEqual(items.map(item => [item.title, item.startsAt, item.allDay]), [['Record Fair', '2026-12-20T00:00:00.000Z', true]]);
});

test('a malformed answer records an error and saves nothing', async () => {
  const { fetch } = fakeFetch({ 'api.anthropic.com': () => claudeReply('not json at all') });
  const ctx = { ...context({}, fetch, { ANTHROPIC_API_KEY: 'k' }), recentPosts: async () => [post('p1', 'Live at Paradiso, 12 Dec. Tickets now')] };
  const result = await postConcertsSource.run(ctx);
  assert.deepEqual(result.items, []);
  assert.equal(result.errors.length, 1);
});

test('a declined request saves nothing', async () => {
  const { fetch } = fakeFetch({ 'api.anthropic.com': () => claudeReply('', 'refusal') });
  const ctx = { ...context({}, fetch, { ANTHROPIC_API_KEY: 'k' }), recentPosts: async () => [post('p1', 'Live at Paradiso, 12 Dec. Tickets now')] };
  const result = await postConcertsSource.run(ctx);
  assert.deepEqual(result.items, []);
  assert.match(result.errors[0], /declined/);
});

test('with nothing new to check, no request is made', async () => {
  const { fetch, calls } = fakeFetch({});
  const ctx = { ...context({}, fetch, { ANTHROPIC_API_KEY: 'k' }), recentPosts: async () => [post('p1', 'New single out now')] };
  assert.deepEqual(await postConcertsSource.run(ctx), { items: [], errors: [] });
  assert.equal(calls.length, 0);
  assert.equal(postConcertsSource.enabled(context({}, fetch)), false);
  assert.equal(postConcertsSource.enabled(ctx), true);
});

test('final review: a show with no title or artists is still named', async () => {
  const { fetch } = fakeFetch({ 'api.anthropic.com': () => claudeReply({ shows: [{ postId: 'p1', artists: [], title: '', date: '2026-12-20', time: null, venue: 'Bimhuis', city: null }] }) });
  const ctx = { ...context({}, fetch, { ANTHROPIC_API_KEY: 'k' }), recentPosts: async () => [post('p1', 'Live at Bimhuis, 20 Dec. Tickets now')] };
  assert.equal(((await postConcertsSource.run(ctx)).items[0] as ConcertItem).title, 'Show');
});
