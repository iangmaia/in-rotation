import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveConfig, type FeedConfigInput } from '../config/schema.ts';
import { handleApp } from '../server/app.ts';
import { calendarToken, saveItems } from '../server/items.ts';
import { LocalDatabase } from '../server/local-db.ts';
import type { Fetcher } from '../server/sources/http.ts';
import type { ConcertItem, PostItem } from '../shared/types.ts';
import { fakeFetch } from './support.ts';

const ORIGIN = 'https://feed.example';
const now = new Date('2026-11-30T12:00:00.000Z');

function app(configInput: FeedConfigInput = {}, options: { fetch?: Fetcher; env?: Record<string, string> } = {}) {
  const db = new LocalDatabase();
  const config = resolveConfig(configInput);
  const fetch = options.fetch ?? fakeFetch({}).fetch;
  const call = async (path: string, init: RequestInit = {}) => {
    const response = await handleApp(new Request(ORIGIN + path, init), { DB: db, ...options.env }, config, { fetch, now: () => now });
    const type = response.headers.get('content-type') ?? '';
    return { status: response.status, headers: response.headers, body: type.includes('json') ? await response.json() : await response.text() };
  };
  const ownerPost = (path: string, body: unknown) => call(path, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { db, call, ownerPost };
}

function post(index: number): PostItem {
  const at = new Date(Date.UTC(2026, 10, 1, 0, index)).toISOString();
  return { id: `p${index}`, source: 'bluesky', kind: 'post', at, url: 'https://x', author: { name: 'A', handle: 'a', avatar: null }, text: `post ${index}`, media: [], link: null };
}

function concert(id: string, startsAt: string, title = 'Band'): ConcertItem {
  return { id, source: 'ticketmaster', kind: 'concert', at: startsAt, startsAt, url: 'https://tickets.example', title, artists: [title], venue: 'Paradiso', city: 'Amsterdam, NL', allDay: false, origin: 'Ticketmaster' };
}

test('app: empty database', async () => {
  const { call } = app();
  assert.deepEqual((await call('/api/feed')).body, { items: [], next: null });
  assert.deepEqual((await call('/api/concerts')).body, { suggestions: [], calendar: null });
  assert.deepEqual((await call('/api/wishlist')).body, { items: [] });
  assert.deepEqual((await call('/api/now-playing')).body, { nowPlaying: null });
  const status = await call('/api/status');
  assert.deepEqual(status.body.enabled, []);
  assert.deepEqual(status.body.sources, []);
  assert.match(status.body.version, /^\d+\.\d+\.\d+$/);
});

test('app: feed paging', async () => {
  const { db, call } = app();
  await saveItems(db, Array.from({ length: 35 }, (_, index) => post(index)), now);
  const first = await call('/api/feed');
  assert.equal(first.body.items.length, 30);
  assert.equal(first.body.items[0].id, 'p34');
  assert.equal(first.body.next, `${first.body.items[29].at}|${first.body.items[29].id}`);
  assert.equal(first.headers.get('cache-control'), 'public, max-age=60');
  const second = await call(`/api/feed?before=${encodeURIComponent(first.body.next)}`);
  assert.equal(second.body.items.length, 5);
  assert.equal(second.body.next, null);
});

test('app: kinds filter and limit clamp', async () => {
  const { db, call } = app();
  await saveItems(db, [...Array.from({ length: 60 }, (_, index) => post(index)), concert('c1', '2026-12-05T19:00:00.000Z')], now);
  assert.equal((await call('/api/feed?limit=500')).body.items.length, 50);
  assert.deepEqual((await call('/api/feed?kinds=release,listen')).body.items, []);
  assert.ok((await call('/api/feed?kinds=post,concert,bogus&limit=100')).body.items.every((item: { kind: string }) => item.kind === 'post'), 'concerts never join the feed');
});

test('app: now-playing is cached', async () => {
  const lastfm = { recenttracks: { track: [{ artist: { '#text': 'Alice Coltrane' }, album: { '#text': 'Journey in Satchidananda' }, name: 'Blue Nile', url: 'https://www.last.fm/x', image: [], '@attr': { nowplaying: 'true' } }] } };
  const { fetch, calls } = fakeFetch({ 'ws.audioscrobbler.com': lastfm });
  const { call } = app({ lastfm: { user: 'iangmaia' } }, { fetch, env: { LASTFM_API_KEY: 'k' } });
  const first = await call('/api/now-playing');
  assert.equal(first.body.nowPlaying.track, 'Blue Nile');
  assert.equal(first.headers.get('cache-control'), 'no-store');
  await call('/api/now-playing');
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.includes('limit=1'));
});

test('app: unknown route and wrong method', async () => {
  const { call } = app();
  assert.equal((await call('/api/nope')).status, 404);
  assert.equal((await call('/api/feed', { method: 'POST' })).status, 405);
});

test('app: saving a suggestion', async () => {
  const { db, call, ownerPost } = app();
  await saveItems(db, [concert('ticketmaster:1', '2026-12-05T19:00:00.000Z'), concert('ticketmaster:2', '2026-12-06T19:00:00.000Z', 'Other')], now);
  assert.equal((await call('/api/concerts')).body.suggestions.length, 2);
  const saved = await ownerPost('/api/owner/events', { suggestionId: 'ticketmaster:1' });
  assert.equal(saved.status, 201);
  assert.equal(saved.body.event.suggestionId, 'ticketmaster:1');
  assert.equal(saved.body.event.venue, 'Paradiso');
  assert.deepEqual((await call('/api/concerts')).body.suggestions.map((s: ConcertItem) => s.id), ['ticketmaster:2']);
  const calendar = await call('/api/owner/calendar');
  assert.deepEqual(calendar.body.events.map((e: { id: string }) => e.id), [saved.body.event.id]);
  assert.match(calendar.body.subscribeUrl, /^https:\/\/feed\.example\/api\/calendar\.ics\?token=[\w-]{43}$/);
  assert.equal((await ownerPost('/api/owner/events', { suggestionId: 'ticketmaster:1' })).body.event.id, saved.body.event.id, 'saving twice keeps one event');
  const removed = await call(`/api/owner/events/${encodeURIComponent(saved.body.event.id)}`, { method: 'DELETE', headers: { origin: ORIGIN } });
  assert.equal(removed.status, 204);
  assert.equal((await call(`/api/owner/events/${encodeURIComponent(saved.body.event.id)}`, { method: 'DELETE', headers: { origin: ORIGIN } })).status, 404);
  assert.equal((await call('/api/concerts')).body.suggestions.length, 2);
  assert.equal((await ownerPost('/api/owner/events', { suggestionId: 'nope' })).status, 404);
});

test('app: manual events', async () => {
  const { call, ownerPost } = app();
  const invalid = await ownerPost('/api/owner/events', { title: '', startsAt: '2026-12-10T20:00:00.000Z', allDay: false, url: 'javascript:x' });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.error, 'invalid');
  assert.equal(invalid.body.problems.length, 2);
  const created = await ownerPost('/api/owner/events', { artists: ['Hermeto Pascoal'], startsAt: '2026-12-10T00:00:00.000Z', allDay: true, venue: 'Bimhuis', city: 'Amsterdam', note: 'Front row' });
  assert.equal(created.status, 201);
  assert.equal(created.body.event.title, 'Hermeto Pascoal');
  assert.equal(created.body.event.suggestionId, null);
  assert.equal((await call('/api/owner/calendar')).body.events.length, 1);
});

test('app: owner writes need same origin JSON', async () => {
  const { call } = app();
  const body = JSON.stringify({ title: 'X', startsAt: '2026-12-10T20:00:00.000Z' });
  assert.equal((await call('/api/owner/events', { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' }, body })).status, 403);
  assert.equal((await call('/api/owner/events', { method: 'POST', headers: { origin: ORIGIN }, body })).status, 403);
  assert.equal((await call('/api/owner/events', { method: 'POST', headers: { 'content-type': 'application/json' }, body })).status, 403);
  assert.equal((await call('/api/owner/events/x', { method: 'DELETE', headers: { origin: 'https://evil.example' } })).status, 403);
  const big = JSON.stringify({ title: 'X', note: 'n'.repeat(9000), startsAt: '2026-12-10T20:00:00.000Z' });
  assert.equal((await call('/api/owner/events', { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: big })).status, 413);
});

test('app: dismiss hides a suggestion', async () => {
  const { db, call, ownerPost } = app();
  await saveItems(db, [concert('ticketmaster:1', '2026-12-05T19:00:00.000Z')], now);
  assert.equal((await ownerPost('/api/owner/dismiss', { id: 'ticketmaster:1' })).status, 204);
  const after = await call('/api/concerts');
  assert.deepEqual(after.body.suggestions, []);
  assert.equal(after.headers.get('cache-control'), 'no-store', 'owner changes show on the next load');
});

test('app: concerts drop past shows and duplicates', async () => {
  const { db, call } = app({ timezone: 'Europe/Amsterdam' });
  await saveItems(db, [
    concert('ticketmaster:past', '2026-11-29T19:00:00.000Z'),
    concert('ticketmaster:a', '2026-12-05T19:00:00.000Z'),
    { ...concert('calendars:a', '2026-12-05T20:00:00.000Z'), source: 'calendars', origin: 'Venue', artists: [] },
  ], now);
  assert.deepEqual((await call('/api/concerts')).body.suggestions.map((s: ConcertItem) => s.id), ['calendars:a']);
});

test('app: calendar.ics needs the token', async () => {
  const { db, call, ownerPost } = app();
  await ownerPost('/api/owner/events', { title: 'Show', startsAt: '2026-12-10T20:00:00.000Z' });
  assert.equal((await call('/api/calendar.ics')).status, 404);
  assert.equal((await call('/api/calendar.ics?token=wrong')).status, 404);
  const token = await calendarToken(db);
  const ok = await call(`/api/calendar.ics?token=${token}`);
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('content-type')!, /^text\/calendar/);
  assert.match(ok.body, /SUMMARY:Show/);
  const rotated = await ownerPost('/api/owner/calendar-token', {});
  assert.ok(!rotated.body.subscribeUrl.endsWith(token));
  assert.equal((await call(`/api/calendar.ics?token=${token}`)).status, 404);
  const download = await call('/api/owner/calendar.ics');
  assert.match(download.headers.get('content-disposition')!, /attachment; filename="sleeve-notes\.ics"/);
});

test('app: a public calendar needs no token and shows on the concerts page', async () => {
  const { call, ownerPost } = app({ concerts: { publicCalendar: true } });
  await ownerPost('/api/owner/events', { title: 'Show', startsAt: '2026-12-10T20:00:00.000Z' });
  assert.equal((await call('/api/calendar.ics')).status, 200);
  assert.equal((await call('/api/concerts')).body.calendar.length, 1);
});

test('app: owner session', async () => {
  const { call } = app();
  assert.deepEqual((await call('/api/owner/session')).body, { owner: true });
});

test('final review: saving or hiding one of a pair of duplicates hides both', async () => {
  const { db, call, ownerPost } = app({ timezone: 'Europe/Amsterdam' });
  const calendarCopy: ConcertItem = { ...concert('calendars:a', '2026-12-05T20:00:00.000Z'), source: 'calendars', origin: 'Venue', artists: [] };
  await saveItems(db, [concert('ticketmaster:a', '2026-12-05T19:00:00.000Z'), calendarCopy, concert('ticketmaster:b', '2026-12-08T19:00:00.000Z', 'Other')], now);
  assert.deepEqual((await call('/api/concerts')).body.suggestions.map((s: ConcertItem) => s.id), ['calendars:a', 'ticketmaster:b']);
  await ownerPost('/api/owner/events', { suggestionId: 'calendars:a' });
  assert.deepEqual((await call('/api/concerts')).body.suggestions.map((s: ConcertItem) => s.id), ['ticketmaster:b']);
  await ownerPost('/api/owner/dismiss', { id: 'ticketmaster:b' });
  await saveItems(db, [{ ...concert('calendars:b', '2026-12-08T20:00:00.000Z', 'Other'), source: 'calendars', origin: 'Venue', artists: [] }], now);
  assert.deepEqual((await call('/api/concerts')).body.suggestions, []);
});

test('final review: an all-day show today stays listed all day', async () => {
  const late = new Date('2026-11-30T21:00:00.000Z'); // 22:00 in Amsterdam
  const db = new LocalDatabase();
  const config = resolveConfig({ timezone: 'Europe/Amsterdam' });
  const call = async (path: string, init: RequestInit = {}) => (await handleApp(new Request(ORIGIN + path, init), { DB: db }, config, { now: () => late })).json();
  await saveItems(db, [{ ...concert('ticketmaster:today', '2026-11-30T00:00:00.000Z'), allDay: true }], late);
  assert.deepEqual((await call('/api/concerts')).suggestions.map((s: ConcertItem) => s.id), ['ticketmaster:today']);
  await call('/api/owner/events', { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Fair', startsAt: '2026-11-30T00:00:00.000Z', allDay: true }) });
  assert.equal((await call('/api/owner/calendar')).events.length, 1);
});

test('final review: feed paging keeps items that share a time', async () => {
  const { db, call } = app();
  const at = '2026-11-30T12:00:00.000Z';
  await saveItems(db, Array.from({ length: 40 }, (_, index) => ({ ...post(index), id: `same${String(index).padStart(2, '0')}`, at })), now);
  const first = await call('/api/feed');
  assert.equal(first.body.items.length, 30);
  const second = await call(`/api/feed?before=${encodeURIComponent(first.body.next)}`);
  assert.equal(second.body.items.length, 10);
  const ids = new Set([...first.body.items, ...second.body.items].map((item: { id: string }) => item.id));
  assert.equal(ids.size, 40);
});
