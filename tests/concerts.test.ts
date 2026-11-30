import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dedupeConcerts } from '../shared/concerts.ts';
import type { ConcertItem, SourceId } from '../shared/types.ts';

function show(source: SourceId, startsAt: string, title: string, artists: string[] = []): ConcertItem {
  return { id: `${source}:${title}`, source, kind: 'concert', at: startsAt, startsAt, url: '', title, artists, venue: null, city: null, allDay: false, origin: source };
}

test('the same artist on the same local day collapses, calendar first', () => {
  const items = [
    show('ticketmaster', '2026-12-05T19:00:00.000Z', 'Nala Sinephro: Live', ['Nala Sinéphro']),
    show('calendars', '2026-12-05T20:30:00.000Z', 'Nala Sinephro'),
    show('post-concerts', '2026-12-05T19:00:00.000Z', 'nala sinephro!'),
    show('ticketmaster', '2026-12-06T19:00:00.000Z', 'Nala Sinephro', ['Nala Sinephro']),
  ];
  const result = dedupeConcerts(items, 'Europe/Amsterdam');
  assert.deepEqual(result.map(item => item.id), ['calendars:Nala Sinephro', 'ticketmaster:Nala Sinephro']);
});

test('post-concerts wins over ticketmaster, and order follows start time', () => {
  const result = dedupeConcerts([
    show('ticketmaster', '2026-12-10T19:00:00.000Z', 'X', ['Band']),
    show('post-concerts', '2026-12-10T18:00:00.000Z', 'Band'),
    show('calendars', '2026-12-01T18:00:00.000Z', 'Other'),
  ], 'UTC');
  assert.deepEqual(result.map(item => item.id), ['calendars:Other', 'post-concerts:Band']);
});
