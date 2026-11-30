import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ticketmasterSource } from '../server/sources/ticketmaster.ts';
import type { ConcertItem } from '../shared/types.ts';
import { context, fakeFetch } from './support.ts';

const events = JSON.parse(readFileSync(new URL('./fixtures/ticketmaster-events.json', import.meta.url), 'utf8'));
const topArtists = JSON.parse(readFileSync(new URL('./fixtures/lastfm-top-artists.json', import.meta.url), 'utf8'));

test('ticketmaster keeps events whose attraction is the artist', async () => {
  const { fetch, calls } = fakeFetch({ 'keyword=Nala': events });
  const result = await ticketmasterSource.run(context({ concerts: { ticketmaster: { artists: ['Nala Sinephro'], lastfmTopArtists: 0, countryCode: 'NL' } } }, fetch, { TICKETMASTER_API_KEY: 'tm' }));
  assert.equal(calls[0].url, 'https://app.ticketmaster.com/discovery/v2/events.json?apikey=tm&keyword=Nala%20Sinephro&classificationName=music&sort=date,asc&size=50&countryCode=NL');
  const items = result.items as ConcertItem[];
  assert.deepEqual(items.map(item => item.id), ['ticketmaster:TM1', 'ticketmaster:TM2']);
  assert.deepEqual(items[0], {
    id: 'ticketmaster:TM1', source: 'ticketmaster', kind: 'concert', at: '2026-12-05T19:00:00.000Z', startsAt: '2026-12-05T19:00:00.000Z', allDay: false,
    url: 'https://www.ticketmaster.nl/event/tm1', title: 'Nala Sinephro', artists: ['Nala Sinephro'], venue: 'Paradiso', city: 'Amsterdam, NL', origin: 'Ticketmaster',
  });
  assert.deepEqual([items[1].startsAt, items[1].allDay], ['2027-01-15T00:00:00.000Z', true]);
});

test('ticketmaster also looks up Last.fm top artists, once each', async () => {
  const { fetch, calls } = fakeFetch({ 'user.gettopartists': topArtists, 'app.ticketmaster.com': { page: { totalElements: 0 } } });
  const result = await ticketmasterSource.run(context({ lastfm: { user: 'iangmaia' }, concerts: { ticketmaster: { artists: ['Nala Sinephro'], lastfmTopArtists: 30 } } }, fetch, { TICKETMASTER_API_KEY: 'tm', LASTFM_API_KEY: 'lf' }));
  assert.equal(calls[0].url, 'https://ws.audioscrobbler.com/2.0/?method=user.gettopartists&user=iangmaia&api_key=lf&format=json&period=6month&limit=30');
  const lookups = calls.filter(call => call.url.includes('app.ticketmaster.com')).map(call => new URL(call.url).searchParams.get('keyword'));
  assert.deepEqual(lookups, ['Nala Sinephro', 'Chris Potter']);
  assert.deepEqual(result.items, []);
});

test('ticketmaster needs a key and an artist', () => {
  const { fetch } = fakeFetch({});
  assert.equal(ticketmasterSource.enabled(context({ concerts: { ticketmaster: { artists: ['A'] } } }, fetch)), false);
  assert.equal(ticketmasterSource.enabled(context({ concerts: { ticketmaster: { lastfmTopArtists: 0 } } }, fetch, { TICKETMASTER_API_KEY: 'tm' })), false);
  assert.equal(ticketmasterSource.enabled(context({ concerts: { ticketmaster: { artists: ['A'] } } }, fetch, { TICKETMASTER_API_KEY: 'tm' })), true);
  assert.equal(ticketmasterSource.enabled(context({ lastfm: { user: 'u' } }, fetch, { TICKETMASTER_API_KEY: 'tm', LASTFM_API_KEY: 'k' })), true);
});
