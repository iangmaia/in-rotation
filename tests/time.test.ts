import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayInZone, zonedToUtc } from '../shared/time.ts';

test('zonedToUtc converts local time in winter and summer', () => {
  assert.equal(zonedToUtc({ year: 2026, month: 12, day: 5, hour: 20, minute: 0, second: 0 }, 'Europe/Amsterdam').toISOString(), '2026-12-05T19:00:00.000Z');
  assert.equal(zonedToUtc({ year: 2026, month: 7, day: 5, hour: 20, minute: 0, second: 0 }, 'Europe/Amsterdam').toISOString(), '2026-07-05T18:00:00.000Z');
  assert.equal(zonedToUtc({ year: 2026, month: 12, day: 10, hour: 21, minute: 30, second: 0 }, 'America/Sao_Paulo').toISOString(), '2026-12-11T00:30:00.000Z');
  assert.equal(zonedToUtc({ year: 2026, month: 1, day: 1, hour: 0, minute: 0, second: 0 }, 'UTC').toISOString(), '2026-01-01T00:00:00.000Z');
});

test('dayInZone gives the local calendar day', () => {
  assert.equal(dayInZone('2026-12-05T23:30:00.000Z', 'Europe/Amsterdam'), '2026-12-06');
  assert.equal(dayInZone('2026-12-05T23:30:00.000Z', 'UTC'), '2026-12-05');
});
