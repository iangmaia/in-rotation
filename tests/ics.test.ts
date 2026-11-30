import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calendarsSource, parseIcs } from '../server/sources/ics.ts';
import type { ConcertItem } from '../shared/types.ts';
import { context, fakeFetch } from './support.ts';

const ics = readFileSync(new URL('./fixtures/calendar.ics', import.meta.url), 'utf8');

test('parseIcs reads UTC, zoned, all-day and floating starts', () => {
  const events = parseIcs(ics, 'Europe/Amsterdam');
  const byUid = Object.fromEntries(events.map(event => [event.uid, event]));
  assert.deepEqual(byUid['utc-1@venue'], { uid: 'utc-1@venue', summary: 'Nala Sinephro', location: 'Paradiso, Amsterdam', url: 'https://venue.example/nala', start: '2026-12-05T19:00:00.000Z', allDay: false });
  assert.equal(byUid['tz-1@venue'].start, '2026-12-11T00:30:00.000Z');
  assert.deepEqual([byUid['allday-1@venue'].start, byUid['allday-1@venue'].allDay], ['2026-12-12T00:00:00.000Z', true]);
  assert.equal(byUid['floating-1@venue'].start, '2026-12-20T19:00:00.000Z');
  assert.equal(byUid['floating-1@venue'].summary, 'A very long summary for a festival night that goes on and on so that the line has to be folded across two lines by the server');
  assert.equal(byUid['todo-1'], undefined);
});

test('parseIcs unescapes text', () => {
  const text = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:x\r\nDTSTART:20261205T190000Z\r\nSUMMARY:Rock\\, Paper\; Scissors\\nLive\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
  assert.equal(parseIcs(text, 'UTC')[0].summary, 'Rock, Paper; Scissors\nLive');
});

test('calendarsSource keeps the coming year and reports a failing calendar', async () => {
  const { fetch, calls } = fakeFetch({ 'venue.example/cal.ics': ics, 'broken.example': 500 });
  const result = await calendarsSource.run(context({
    timezone: 'Europe/Amsterdam',
    concerts: { calendars: [{ name: 'Venue', url: 'webcal://venue.example/cal.ics' }, { name: 'Broken', url: 'https://broken.example/x.ics' }] },
  }, fetch));
  assert.equal(calls[0].url, 'https://venue.example/cal.ics');
  assert.deepEqual(result.errors, ['Broken: 500']);
  const items = result.items as ConcertItem[];
  assert.deepEqual(items.map(item => item.title).sort(), ['A very long summary for a festival night that goes on and on so that the line has to be folded across two lines by the server', 'Hermeto Pascoal e Grupo', 'Nala Sinephro', 'Record Fair']);
  const nala = items.find(item => item.title === 'Nala Sinephro')!;
  assert.equal(nala.origin, 'Venue');
  assert.equal(nala.source, 'calendars');
  assert.equal(nala.kind, 'concert');
  assert.equal(nala.at, nala.startsAt);
  assert.equal(nala.venue, 'Paradiso, Amsterdam');
  assert.equal(nala.url, 'https://venue.example/nala');
  assert.equal(nala.id, 'calendars:Venue:utc-1@venue:2026-12-05T19:00:00.000Z');
});
