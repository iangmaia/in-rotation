import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toIcs } from '../server/ics-export.ts';
import { parseIcs } from '../server/sources/ics.ts';
import type { SavedEvent } from '../shared/types.ts';

const now = new Date('2026-11-30T12:00:00.000Z');

function saved(overrides: Partial<SavedEvent>): SavedEvent {
  return { id: 'e1', title: 'Show', artists: [], venue: null, city: null, startsAt: '2026-12-05T19:00:00.000Z', allDay: false, url: null, note: null, suggestionId: null, savedAt: now.toISOString(), ...overrides };
}

test('toIcs round-trips timed and all-day events', () => {
  const text = toIcs([
    saved({ id: 'timed', artists: ['Nala Sinephro'], venue: 'Paradiso', city: 'Amsterdam', url: 'https://venue.example/nala', note: 'With Ana; row 3' }),
    saved({ id: 'allday', title: 'Record Fair', startsAt: '2026-12-12T00:00:00.000Z', allDay: true }),
  ], 'sleeve notes', now);
  assert.ok(text.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(text.includes('X-WR-CALNAME:sleeve notes\r\n'));
  assert.ok(text.includes('DTSTART;VALUE=DATE:20261212\r\n'));
  assert.ok(text.includes('DTEND;VALUE=DATE:20261213\r\n'));
  assert.ok(text.includes('DESCRIPTION:With Ana\\; row 3\r\n'));
  assert.ok(text.endsWith('END:VCALENDAR\r\n'));
  const [timed, allDay] = parseIcs(text, 'UTC');
  assert.deepEqual(timed, { uid: 'timed@sleeve-notes', summary: 'Nala Sinephro', location: 'Paradiso, Amsterdam', url: 'https://venue.example/nala', start: '2026-12-05T19:00:00.000Z', allDay: false });
  assert.deepEqual([allDay.summary, allDay.start, allDay.allDay], ['Record Fair', '2026-12-12T00:00:00.000Z', true]);
});

test('long lines are folded at 75 octets and still parse', () => {
  const title = 'Ç'.repeat(40) + ' festival '.repeat(16);
  const text = toIcs([saved({ title })], 'x', now);
  for (const line of text.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, `line too long: ${line.length}`);
  assert.equal(parseIcs(text, 'UTC')[0].summary, title);
});
