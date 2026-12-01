import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveConfig } from '../config/schema.ts';
import { listItems, listRuns, recordRun, saveItems } from '../server/items.ts';
import { LocalDatabase } from '../server/local-db.ts';
import { refresh } from '../server/refresh.ts';
import type { Source, SourceResult } from '../server/sources/types.ts';
import type { PostItem, SourceId, WishItem } from '../shared/types.ts';
import { fakeFetch } from './support.ts';

const now = new Date('2026-11-30T12:00:00.000Z');
const config = resolveConfig({});
const { fetch } = fakeFetch({});

function post(id: string, source: SourceId = 'bluesky'): PostItem {
  return { id, source, kind: 'post', at: '2026-11-29T00:00:00.000Z', url: 'https://x', author: { name: 'A', handle: 'a', avatar: null }, text: id, media: [], link: null };
}

function fakeSource(id: SourceId, run: () => Promise<SourceResult>, intervalMinutes = 30): Source & { runs: number } {
  const source = { id, intervalMinutes, runs: 0, enabled: () => true, run: () => { source.runs++; return run(); } };
  return source;
}

test('refresh runs only due sources', async () => {
  const db = new LocalDatabase();
  const recent = fakeSource('bluesky', async () => ({ items: [], errors: [] }));
  const due = fakeSource('mastodon', async () => ({ items: [post('m1', 'mastodon')], errors: [] }));
  await recordRun(db, { source: 'bluesky', lastRunAt: new Date(now.getTime() - 10 * 60_000).toISOString(), lastOkAt: null, error: null, saved: 0 });
  const result = await refresh({ db, config, env: { DB: db }, fetch, now, budgetMs: 1000, sources: [recent, due] });
  assert.deepEqual(result, { ran: ['mastodon'], skipped: ['bluesky'], failed: [] });
  assert.equal(recent.runs, 0);
  assert.equal(due.runs, 1);
  const status = (await listRuns(db)).find(run => run.source === 'mastodon')!;
  assert.deepEqual(status, { source: 'mastodon', lastRunAt: now.toISOString(), lastOkAt: now.toISOString(), error: null, saved: 1 });
});

test('disabled sources are skipped', async () => {
  const db = new LocalDatabase();
  const off = { ...fakeSource('instagram', async () => ({ items: [], errors: [] })), enabled: () => false };
  const result = await refresh({ db, config, env: { DB: db }, fetch, now, budgetMs: 1000, sources: [off] });
  assert.deepEqual(result, { ran: [], skipped: ['instagram'], failed: [] });
});

test('a slow source times out without blocking the rest', async () => {
  const db = new LocalDatabase();
  const slow = fakeSource('bluesky', () => new Promise<SourceResult>(() => {}));
  const quick = fakeSource('mastodon', async () => ({ items: [post('m1', 'mastodon')], errors: [] }));
  const started = Date.now();
  const result = await refresh({ db, config, env: { DB: db }, fetch, now, budgetMs: 50, sources: [slow, quick] });
  assert.ok(Date.now() - started < 500);
  assert.deepEqual(result.failed, ['bluesky']);
  assert.equal((await listItems(db, { kinds: ['post'], order: 'desc', limit: 10 })).length, 1);
  assert.equal((await listRuns(db)).find(run => run.source === 'bluesky')!.error, 'timed out');
});

test('a failing source keeps its old items', async () => {
  const db = new LocalDatabase();
  await saveItems(db, [post('old')], now);
  await recordRun(db, { source: 'bluesky', lastRunAt: '2026-11-01T00:00:00.000Z', lastOkAt: '2026-11-01T00:00:00.000Z', error: null, saved: 1 });
  const broken = fakeSource('bluesky', async () => { throw new Error('upstream down'); });
  await refresh({ db, config, env: { DB: db }, fetch, now, budgetMs: 1000, sources: [broken] });
  assert.equal((await listItems(db, { kinds: ['post'], order: 'desc', limit: 10 })).length, 1);
  const status = (await listRuns(db))[0];
  assert.equal(status.error, 'upstream down');
  assert.equal(status.lastOkAt, '2026-11-01T00:00:00.000Z');
  assert.equal(status.lastRunAt, now.toISOString());
});

test('partial errors are recorded with what was saved', async () => {
  const db = new LocalDatabase();
  const partial = fakeSource('bluesky', async () => ({ items: [post('p1')], errors: ['gone.bsky.social: 400'] }));
  await refresh({ db, config, env: { DB: db }, fetch, now, budgetMs: 1000, sources: [partial] });
  const status = (await listRuns(db))[0];
  assert.equal(status.error, 'gone.bsky.social: 400');
  assert.equal(status.lastOkAt, now.toISOString());
});

test('replaceKinds removes vanished wishes', async () => {
  const db = new LocalDatabase();
  const wish = (id: string): WishItem => ({ id, source: 'discogs', kind: 'wish', at: '2026-11-01T00:00:00.000Z', url: 'https://x', artist: 'A', title: id, image: null });
  await saveItems(db, [wish('w1'), wish('w2')], now);
  const source = fakeSource('discogs', async () => ({ items: [wish('w2')], replaceKinds: ['wish'], errors: [] }));
  await refresh({ db, config, env: { DB: db }, fetch, now, budgetMs: 1000, sources: [source] });
  assert.deepEqual((await listItems(db, { kinds: ['wish'], order: 'desc', limit: 10 })).map(item => item.id), ['w2']);
});

test('sources get database-backed helpers', async () => {
  const db = new LocalDatabase();
  await saveItems(db, [post('known')], now);
  let seen: { known: string[]; recent: string[]; cached: unknown } | null = null;
  const source = fakeSource('bluesky', async () => ({ items: [], errors: [] }));
  source.run = async function (ctx) {
    await ctx.cache!.set('k', 'v', 1000);
    seen = { known: [...await ctx.knownIds!(['known', 'new'])], recent: (await ctx.recentPosts!(5)).map(p => p.id), cached: await ctx.cache!.get('k') };
    return { items: [], errors: [] };
  };
  await refresh({ db, config, env: { DB: db }, fetch, now, budgetMs: 1000, sources: [source] });
  assert.deepEqual(seen, { known: ['known'], recent: ['known'], cached: 'v' });
});

test('final review: a refresh already running makes a second one skip', async () => {
  const db = new LocalDatabase();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const slow = fakeSource('bluesky', async () => { await gate; return { items: [post('p1')], errors: [] }; });
  const first = refresh({ db, config, env: { DB: db }, fetch, now, budgetMs: 1000, sources: [slow] });
  await new Promise(resolve => setTimeout(resolve, 20));
  const second = await refresh({ db, config, env: { DB: db }, fetch, now, budgetMs: 1000, sources: [slow] });
  assert.equal(second.busy, true);
  assert.deepEqual(second.ran, []);
  release();
  assert.deepEqual((await first).ran, ['bluesky']);
  assert.equal(slow.runs, 1);
  const later = await refresh({ db, config, env: { DB: db }, fetch, now: new Date(now.getTime() + 31 * 60_000), budgetMs: 1000, sources: [slow] });
  assert.deepEqual(later.ran, ['bluesky'], 'the lock is released afterwards');
});

test('final review: afterSave runs only once items are stored', async () => {
  const db = new LocalDatabase();
  const order: string[] = [];
  const source = fakeSource('post-concerts', async () => ({ items: [post('p1', 'post-concerts')], errors: [], afterSave: async () => { order.push(`after:${(await listItems(db, { kinds: ['post'], order: 'desc', limit: 5 })).length}`); } }));
  await refresh({ db, config, env: { DB: db }, fetch, now, budgetMs: 1000, sources: [source] });
  assert.deepEqual(order, ['after:1']);
});

test('a failed source retries at the next cron run instead of waiting its whole interval', async () => {
  const db = new LocalDatabase();
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();
  const failedHalfHourAgo = fakeSource('bandcamp-fan', async () => ({ items: [], errors: [] }), 360);
  const okHalfHourAgo = fakeSource('discogs', async () => ({ items: [], errors: [] }), 360);
  const failedJustNow = fakeSource('ticketmaster', async () => ({ items: [], errors: [] }), 720);
  await recordRun(db, { source: 'bandcamp-fan', lastRunAt: ago(30), lastOkAt: ago(2000), error: 'saving failed: x', saved: 0 });
  await recordRun(db, { source: 'discogs', lastRunAt: ago(30), lastOkAt: ago(30), error: null, saved: 3 });
  await recordRun(db, { source: 'ticketmaster', lastRunAt: ago(10), lastOkAt: null, error: '429', saved: 0 });
  const result = await refresh({ db, config, env: { DB: db }, fetch, now, budgetMs: 1000, sources: [failedHalfHourAgo, okHalfHourAgo, failedJustNow] });
  assert.deepEqual(result, { ran: ['bandcamp-fan'], skipped: ['discogs', 'ticketmaster'], failed: [] });
});
