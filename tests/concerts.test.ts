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

test('an all-day event keys on its own date, west of UTC too', () => {
  const allDay = { ...show('calendars', '2026-12-05T00:00:00.000Z', 'Band'), allDay: true };
  const evening = show('ticketmaster', '2026-12-05T23:00:00.000Z', 'X', ['Band']); // 20:00 on 5 Dec in São Paulo
  assert.deepEqual(dedupeConcerts([evening, allDay], 'America/Sao_Paulo').map(item => item.id), ['calendars:Band']);
});

test('isUpcoming keeps today\'s all-day shows all day, and timed shows until six hours after they start', async () => {
  const { isUpcoming } = await import('../shared/concerts.ts');
  const now = new Date('2026-12-05T22:00:00.000Z'); // 23:00 in Amsterdam, 14:00 in Los Angeles
  assert.equal(isUpcoming({ startsAt: '2026-12-05T00:00:00.000Z', allDay: true }, now, 'Europe/Amsterdam'), true);
  assert.equal(isUpcoming({ startsAt: '2026-12-05T00:00:00.000Z', allDay: true }, now, 'America/Los_Angeles'), true);
  assert.equal(isUpcoming({ startsAt: '2026-12-04T00:00:00.000Z', allDay: true }, now, 'Europe/Amsterdam'), false);
  assert.equal(isUpcoming({ startsAt: '2026-12-05T17:00:00.000Z', allDay: false }, now, 'UTC'), true);
  assert.equal(isUpcoming({ startsAt: '2026-12-05T15:00:00.000Z', allDay: false }, now, 'UTC'), false);
});
