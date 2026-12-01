import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LocalDatabase } from '../server/local-db.ts';
import {
  cacheGet, cacheSet, calendarToken, deleteEvent, dismiss, dismissedIds, existingIds, listEvents, listItems,
  listRuns, prune, recordRun, replaceItems, saveEvent, saveItems,
} from '../server/items.ts';
import type { ConcertItem, PostItem, SavedEvent, WishItem } from '../shared/types.ts';

const now = new Date('2026-11-30T12:00:00.000Z');

function post(id: string, at: string, text = 'hello'): PostItem {
  return { id, source: 'bluesky', kind: 'post', at, url: `https://bsky.app/${id}`, author: { name: 'A', handle: 'a.bsky.social', avatar: null }, text, media: [], link: null };
}

function concert(id: string, startsAt: string): ConcertItem {
  return { id, source: 'ticketmaster', kind: 'concert', at: startsAt, startsAt, url: 'https://example.com', title: 'Show', artists: ['Band'], venue: 'Paradiso', city: 'Amsterdam, NL', allDay: false, origin: 'Ticketmaster' };
}

function wish(id: string, source: 'discogs' | 'bandcamp-fan'): WishItem {
  return { id, source, kind: 'wish', at: '2026-11-01T00:00:00.000Z', url: 'https://example.com', artist: 'Artist', title: id, image: null };
}

function event(id: string, startsAt: string): SavedEvent {
  return { id, title: 'Show', artists: ['Band'], venue: null, city: null, startsAt, allDay: false, url: null, note: null, suggestionId: null, savedAt: now.toISOString() };
}

test('saveItems inserts then updates in place', async () => {
  const db = new LocalDatabase();
  assert.equal(await saveItems(db, [post('p1', '2026-11-01T00:00:00.000Z', 'first')], now), 1);
  assert.equal(await saveItems(db, [post('p1', '2026-11-01T00:00:00.000Z', 'second')], now), 0);
  const items = await listItems(db, { kinds: ['post'], order: 'desc', limit: 10 });
  assert.equal(items.length, 1);
  assert.equal((items[0] as PostItem).text, 'second');
});

test('listItems orders and pages', async () => {
  const db = new LocalDatabase();
  await saveItems(db, [post('a', '2026-11-01T00:00:00.000Z'), post('c', '2026-11-03T00:00:00.000Z'), post('b', '2026-11-02T00:00:00.000Z')], now);
  const first = await listItems(db, { kinds: ['post'], order: 'desc', limit: 2 });
  assert.deepEqual(first.map(item => item.at), ['2026-11-03T00:00:00.000Z', '2026-11-02T00:00:00.000Z']);
  const older = await listItems(db, { kinds: ['post'], order: 'desc', limit: 2, before: '2026-11-02T00:00:00.000Z' });
  assert.deepEqual(older.map(item => item.at), ['2026-11-01T00:00:00.000Z']);
  const later = await listItems(db, { kinds: ['post'], order: 'asc', limit: 5, after: '2026-11-01T00:00:00.000Z' });
  assert.deepEqual(later.map(item => item.id), ['b', 'c']);
});

test('listItems clamps the limit', async () => {
  const db = new LocalDatabase();
  await saveItems(db, Array.from({ length: 3 }, (_, index) => post(`p${index}`, `2026-11-0${index + 1}T00:00:00.000Z`)), now);
  assert.equal((await listItems(db, { kinds: ['post'], order: 'desc', limit: 0 })).length, 1);
  assert.equal((await listItems(db, { kinds: ['post'], order: 'desc', limit: Number.NaN })).length, 1);
});

test('listItems filters kinds', async () => {
  const db = new LocalDatabase();
  await saveItems(db, [post('p', '2026-11-01T00:00:00.000Z'), concert('c', '2026-12-10T20:00:00.000Z')], now);
  const concerts = await listItems(db, { kinds: ['concert'], order: 'asc', limit: 10 });
  assert.deepEqual(concerts.map(item => item.id), ['c']);
  assert.deepEqual(await listItems(db, { kinds: [], order: 'asc', limit: 10 }), []);
});

test('replaceItems drops what disappeared', async () => {
  const db = new LocalDatabase();
  await saveItems(db, [wish('w1', 'discogs'), wish('w2', 'discogs'), wish('bc', 'bandcamp-fan')], now);
  await replaceItems(db, 'discogs', ['wish'], [wish('w2', 'discogs')], now);
  const ids = (await listItems(db, { kinds: ['wish'], order: 'desc', limit: 10 })).map(item => item.id).sort();
  assert.deepEqual(ids, ['bc', 'w2']);
});

test('replaceItems with nothing clears that source', async () => {
  const db = new LocalDatabase();
  await saveItems(db, [wish('w1', 'discogs')], now);
  await replaceItems(db, 'discogs', ['wish'], [], now);
  assert.deepEqual(await listItems(db, { kinds: ['wish'], order: 'desc', limit: 10 }), []);
});

test('existingIds reports which ids are stored', async () => {
  const db = new LocalDatabase();
  await saveItems(db, [post('p1', '2026-11-01T00:00:00.000Z')], now);
  assert.deepEqual([...await existingIds(db, ['p1', 'p2'])], ['p1']);
  assert.deepEqual([...await existingIds(db, [])], []);
});

test('prune keeps upcoming concerts and recent posts', async () => {
  const db = new LocalDatabase();
  await saveItems(db, [
    post('old', '2026-07-01T00:00:00.000Z'), post('recent', '2026-11-01T00:00:00.000Z'),
    concert('past', '2026-11-20T20:00:00.000Z'), concert('soon', '2026-12-10T20:00:00.000Z'),
  ], now);
  await saveEvent(db, event('saved-past', '2026-01-01T20:00:00.000Z'));
  await prune(db, now);
  const ids = (await listItems(db, { kinds: ['post', 'concert'], order: 'asc', limit: 10 })).map(item => item.id).sort();
  assert.deepEqual(ids, ['recent', 'soon']);
  assert.equal((await listEvents(db)).length, 1);
});

test('cache expires', async () => {
  const db = new LocalDatabase();
  await cacheSet(db, 'k', { value: 1 }, 30_000, now);
  assert.deepEqual(await cacheGet(db, 'k', new Date(now.getTime() + 29_999)), { value: 1 });
  assert.equal(await cacheGet(db, 'k', new Date(now.getTime() + 30_000)), null);
  await cacheSet(db, 'k', { value: 2 }, 30_000, new Date(now.getTime() + 30_000));
  assert.deepEqual(await cacheGet(db, 'k', new Date(now.getTime() + 30_001)), { value: 2 });
});

test('runs round-trip', async () => {
  const db = new LocalDatabase();
  await recordRun(db, { source: 'bluesky', lastRunAt: '2026-11-30T10:00:00.000Z', lastOkAt: null, error: 'boom', saved: 0 });
  await recordRun(db, { source: 'bluesky', lastRunAt: '2026-11-30T11:00:00.000Z', lastOkAt: '2026-11-30T11:00:00.000Z', error: null, saved: 4 });
  assert.deepEqual(await listRuns(db), [{ source: 'bluesky', lastRunAt: '2026-11-30T11:00:00.000Z', lastOkAt: '2026-11-30T11:00:00.000Z', error: null, saved: 4 }]);
});

test('saved events', async () => {
  const db = new LocalDatabase();
  await saveEvent(db, event('later', '2026-12-20T20:00:00.000Z'));
  await saveEvent(db, event('sooner', '2026-12-05T20:00:00.000Z'));
  assert.deepEqual((await listEvents(db)).map(e => e.id), ['sooner', 'later']);
  assert.deepEqual((await listEvents(db, '2026-12-10T00:00:00.000Z')).map(e => e.id), ['later']);
  await saveEvent(db, { ...event('later', '2026-12-20T20:00:00.000Z'), note: 'with Ana' });
  assert.equal((await listEvents(db)).find(e => e.id === 'later')?.note, 'with Ana');
  assert.equal(await deleteEvent(db, 'later'), true);
  assert.equal(await deleteEvent(db, 'later'), false);
});

test('dismissals', async () => {
  const db = new LocalDatabase();
  await dismiss(db, 'ticketmaster:1', now);
  await dismiss(db, 'ticketmaster:1', now);
  assert.deepEqual([...await dismissedIds(db)], ['ticketmaster:1']);
});

test('calendar token', async () => {
  const db = new LocalDatabase();
  const first = await calendarToken(db);
  assert.equal(first.length, 43);
  assert.match(first, /^[A-Za-z0-9_-]+$/);
  assert.equal(await calendarToken(db), first);
  const rotated = await calendarToken(db, true);
  assert.notEqual(rotated, first);
  assert.equal(await calendarToken(db), rotated);
});

test('ids longer than a MySQL key are shortened consistently', async () => {
  const { storageId, getItem } = await import('../server/items.ts');
  const db = new LocalDatabase();
  const long = 'calendars:Venue:' + 'x'.repeat(300);
  assert.equal(storageId('short:id'), 'short:id');
  assert.ok(storageId(long).length <= 180);
  assert.notEqual(storageId(long), storageId(long + 'y'));
  await saveItems(db, [post(long, '2026-11-01T00:00:00.000Z')], now);
  const [stored] = await listItems(db, { kinds: ['post'], order: 'desc', limit: 1 });
  assert.equal(stored.id, storageId(long));
  assert.deepEqual([...await existingIds(db, [long, 'other'])], [long]);
  assert.equal((await getItem(db, stored.id))?.id, stored.id);
  assert.equal(await getItem(db, 'missing'), null);
  await replaceItems(db, 'bluesky', ['post'], [post(long, '2026-11-01T00:00:00.000Z')], now);
  assert.equal((await listItems(db, { kinds: ['post'], order: 'desc', limit: 5 })).length, 1);
});

test('final review: new items are written in batches', async () => {
  const { countingDatabase } = await import('./count-db.ts');
  const { database, operations } = countingDatabase(new LocalDatabase());
  await saveItems(database, Array.from({ length: 120 }, (_, index) => post(`b${index}`, '2026-11-01T00:00:00.000Z')), now);
  assert.ok(operations.filter(op => op === 'INSERT').length <= 3, `inserts: ${operations.filter(op => op === 'INSERT').length}`);
  assert.equal((await listItems(database, { kinds: ['post'], order: 'desc', limit: 100 })).length, 100);
});

test('final review: a lock is held until released or expired', async () => {
  const { acquireLock, releaseLock } = await import('../server/items.ts');
  const db = new LocalDatabase();
  assert.equal(await acquireLock(db, 'refresh', 60_000, now), true);
  assert.equal(await acquireLock(db, 'refresh', 60_000, now), false);
  assert.equal(await acquireLock(db, 'refresh', 60_000, new Date(now.getTime() + 60_001)), true, 'an expired lock can be taken');
  await releaseLock(db, 'refresh');
  assert.equal(await acquireLock(db, 'refresh', 60_000, now), true);
});

test('Spacefast: no statement binds more than 256 values', async () => {
  const { paramLimitedDatabase } = await import('./count-db.ts');
  const db = paramLimitedDatabase(new LocalDatabase(), 256);
  const items = Array.from({ length: 300 }, (_, index) => post(`p${index}`, '2026-11-01T00:00:00.000Z'));
  assert.equal(await saveItems(db, items, now), 300);
  assert.equal((await existingIds(db, items.map(item => item.id))).size, 300);
  await replaceItems(db, 'bluesky', ['post'], items.slice(0, 10), now);
  assert.equal((await listItems(db, { kinds: ['post'], order: 'desc', limit: 50 })).length, 10);
});
