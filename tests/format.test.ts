import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listJoin, shortDate, sourceLabel, timeAgo } from '../src/format.ts';

const now = new Date('2026-11-30T12:00:00.000Z');
const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();

test('timeAgo counts minutes, hours and days, then shows the date', () => {
  assert.equal(timeAgo(ago(30_000), now, 'UTC'), 'just now');
  assert.equal(timeAgo(ago(-120_000), now, 'UTC'), 'just now', 'a time slightly in the future is now');
  assert.equal(timeAgo(ago(60_000), now, 'UTC'), '1 min');
  assert.equal(timeAgo(ago(5 * 60_000), now, 'UTC'), '5 min');
  assert.equal(timeAgo(ago(59 * 60_000), now, 'UTC'), '59 min');
  assert.equal(timeAgo(ago(3 * 3600_000), now, 'UTC'), '3 h');
  assert.equal(timeAgo(ago(23 * 3600_000), now, 'UTC'), '23 h');
  assert.equal(timeAgo(ago(2 * 86_400_000), now, 'UTC'), '2 d');
  assert.equal(timeAgo(ago(6 * 86_400_000), now, 'UTC'), '6 d');
  assert.equal(timeAgo('2026-11-14T10:00:00.000Z', now, 'UTC'), '14 Nov');
  assert.equal(timeAgo('2025-11-14T10:00:00.000Z', now, 'UTC'), '14 Nov 2025');
});

test('shortDate drops the year only for this year', () => {
  assert.equal(shortDate('2026-12-04T00:00:00.000Z', now, 'UTC'), '4 Dec');
  assert.equal(shortDate('2027-01-29T00:00:00.000Z', now, 'UTC'), '29 Jan 2027');
});

test('sourceLabel and listJoin read naturally', () => {
  assert.equal(sourceLabel('bandcamp-releases'), 'Bandcamp');
  assert.equal(sourceLabel('lastfm'), 'Last.fm');
  assert.equal(listJoin(['Bluesky']), 'Bluesky');
  assert.equal(listJoin(['Bluesky', 'Last.fm']), 'Bluesky and Last.fm');
  assert.equal(listJoin(['Bluesky', 'Last.fm', 'Bandcamp']), 'Bluesky, Last.fm and Bandcamp');
});
