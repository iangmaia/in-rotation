import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  bandcampFanSource, bandcampReleasesSource, fetchFanList, followedArtists, normalizeBandcampArtist, parseAlbumPage, parseFanId, parseMusicGrid,
} from '../server/sources/bandcamp.ts';
import { SourceError } from '../server/sources/http.ts';
import type { ReleaseItem, WishItem } from '../shared/types.ts';
import { context, fakeFetch, json } from './support.ts';

const fanPage = readFileSync(new URL('./fixtures/bandcamp-fan.html', import.meta.url), 'utf8');
const musicPage = readFileSync(new URL('./fixtures/bandcamp-music.html', import.meta.url), 'utf8');
const albumPage = readFileSync(new URL('./fixtures/bandcamp-album.html', import.meta.url), 'utf8');

const wishlistItems = [
  { item_title: 'Alive Today', band_name: 'Saxophone Player', item_url: 'https://sax.bandcamp.com/album/alive-today', item_art_id: 3015, added: '25 Nov 2026 20:36:53 GMT', token: '1795:1:a::' },
  { item_title: 'No Art', band_name: 'Quiet Trio', item_url: 'https://quiet.bandcamp.com/album/no-art', item_art_id: null, added: '19 Nov 2026 09:32:20 GMT', token: '1794:2:a::' },
];
const collectionItems = [
  { item_title: 'Nighthawks', band_name: 'Night Band', item_url: 'https://night.bandcamp.com/album/nighthawks', item_art_id: 1885, added: '12 Nov 2026 20:28:42 GMT', purchased: '12 Nov 2026 20:28:43 GMT' },
];

test('parseFanId reads the fan id from the page data', () => {
  assert.equal(parseFanId(fanPage), 12345);
  assert.throws(() => parseFanId('<html></html>'), SourceError);
});

test('fetchFanList follows tokens until it has enough', async () => {
  const bodies: unknown[] = [];
  let page = 0;
  const { fetch } = fakeFetch({
    'fancollection/1/wishlist_items': (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      page++;
      return json({ items: page === 1 ? [wishlistItems[0]] : [wishlistItems[1]], more_available: page === 1, last_token: `t${page}` });
    },
  });
  const items = await fetchFanList(context({}, fetch), 12345, 'wishlist_items', 10);
  assert.equal(items.length, 2);
  assert.equal((bodies[0] as { fan_id: number }).fan_id, 12345);
  assert.match((bodies[0] as { older_than_token: string }).older_than_token, /^\d+::a::$/);
  assert.equal((bodies[1] as { older_than_token: string }).older_than_token, 't1');
  assert.equal((bodies[0] as { count: number }).count, 100);
});

test('fetchFanList stops at max and reads followeers for following', async () => {
  const { fetch, calls } = fakeFetch({
    'following_bands': { followeers: [{ name: 'A' }, { name: 'B' }, { name: 'C' }], more_available: true, last_token: 'next' },
  });
  const items = await fetchFanList(context({}, fetch), 1, 'following_bands', 2);
  assert.equal(items.length, 2);
  assert.equal(calls.length, 1);
  assert.equal(JSON.parse(String(calls[0].init?.body)).older_than_token, '9999999999:9999999999');
});

test('bandcampFanSource maps the wishlist and purchases', async () => {
  const { fetch } = fakeFetch({
    'bandcamp.com/testfan': fanPage,
    'wishlist_items': { items: wishlistItems, more_available: false, last_token: 'x' },
    'collection_items': { items: collectionItems, more_available: false, last_token: 'y' },
  });
  const result = await bandcampFanSource.run(context({ bandcamp: { fan: 'testfan' } }, fetch));
  assert.deepEqual(result.replaceKinds, ['wish', 'collected']);
  const [first, second, bought] = result.items as WishItem[];
  assert.deepEqual(first, { id: 'bandcamp:wish:https://sax.bandcamp.com/album/alive-today', source: 'bandcamp-fan', kind: 'wish', at: '2026-11-25T20:36:53.000Z', url: 'https://sax.bandcamp.com/album/alive-today', artist: 'Saxophone Player', title: 'Alive Today', image: 'https://f4.bcbits.com/img/a3015_10.jpg' });
  assert.equal(second.image, null);
  assert.equal(bought.kind, 'collected');
  assert.equal(bought.id, 'bandcamp:collected:https://night.bandcamp.com/album/nighthawks');
  assert.equal(bought.at, '2026-11-12T20:28:43.000Z');
});

test('normalizeBandcampArtist accepts names, hosts and URLs', () => {
  assert.equal(normalizeBandcampArtist('warprecords'), 'https://warprecords.bandcamp.com');
  assert.equal(normalizeBandcampArtist('warprecords.bandcamp.com'), 'https://warprecords.bandcamp.com');
  assert.equal(normalizeBandcampArtist('https://warprecords.bandcamp.com/music'), 'https://warprecords.bandcamp.com');
  assert.equal(normalizeBandcampArtist('https://music.example.com/'), 'https://music.example.com');
});

test('followedArtists prefers a custom domain', () => {
  assert.deepEqual(followedArtists([
    { name: 'A', url_hints: { subdomain: 'tractata', custom_domain: null } },
    { name: 'B', url_hints: { subdomain: 'bee', custom_domain: 'music.bee.example' } },
    { name: 'C', url_hints: {} },
  ]), ['https://tractata.bandcamp.com', 'https://music.bee.example']);
});

test('parseMusicGrid reads releases, overrides and lazy images', () => {
  assert.deepEqual(parseMusicGrid(musicPage, 'https://okay.bandcamp.com'), [
    { url: 'https://lonely.bandcamp.com/album/home-recordings', title: 'Home Recordings', artist: 'Lonely Lady', image: 'https://f4.bcbits.com/img/a111_2.jpg' },
    { url: 'https://okay.bandcamp.com/album/label-sampler', title: 'Label Sampler & Friends', artist: 'Okay Records', image: 'https://f4.bcbits.com/img/a222_2.jpg' },
  ]);
});

test('parseAlbumPage reads the structured data', () => {
  assert.deepEqual(parseAlbumPage(albumPage), { url: 'https://lonely.bandcamp.com/album/home-recordings', title: 'Home Recordings', artist: 'Lonely Lady', image: 'https://f4.bcbits.com/img/a111_10.jpg', datePublished: '2027-01-29T00:00:00.000Z' });
  assert.equal(parseAlbumPage('<html></html>'), null);
});

test('releases: future dates sit at now, known releases are not fetched again, missing artists are reported', async () => {
  const past = albumPage.replace('29 Jan 2027', '02 Oct 2026').replace(/home-recordings/g, 'label-sampler').replace(/"name":"Home Recordings"/, '"name":"Label Sampler & Friends"');
  const { fetch, calls } = fakeFetch({
    'okay.bandcamp.com/music': musicPage,
    'gone.bandcamp.com/music': 404,
    'lonely.bandcamp.com/album/home-recordings': albumPage,
    'okay.bandcamp.com/album/label-sampler': past,
  });
  const ctx = context({ bandcamp: { artists: ['okay', 'gone'], followed: false } }, fetch);
  const result = await bandcampReleasesSource.run(ctx);
  const releases = result.items as ReleaseItem[];
  assert.deepEqual(result.errors, ['https://gone.bandcamp.com: 404']);
  assert.equal(releases.length, 2);
  const future = releases.find(release => release.title === 'Home Recordings')!;
  assert.equal(future.at, ctx.now.toISOString());
  assert.equal(future.releaseDate, '2027-01-29T00:00:00.000Z');
  assert.equal(future.id, 'bandcamp:release:https://lonely.bandcamp.com/album/home-recordings');
  assert.equal(future.source, 'bandcamp-releases');
  assert.equal(releases.find(release => release.title !== 'Home Recordings')!.at, '2026-10-02T00:00:00.000Z');

  const { saveItems } = await import('../server/items.ts');
  await saveItems(ctx.env.DB, releases, ctx.now);
  const albumCalls = calls.filter(call => call.url.includes('/album/')).length;
  const again = await bandcampReleasesSource.run({ ...ctx, now: new Date(ctx.now.getTime() + 13 * 3600_000), cache: undefined });
  assert.equal(again.items.length, 0);
  assert.equal(calls.filter(call => call.url.includes('/album/')).length, albumCalls, 'known albums are not fetched again');
});

test('releases rotate through many artists, 30 per run', async () => {
  const artists = Array.from({ length: 35 }, (_, index) => `artist${index}`);
  const { fetch, calls } = fakeFetch({ '/music': '<html><body></body></html>' });
  const ctx = context({ bandcamp: { artists, followed: false } }, fetch);
  await bandcampReleasesSource.run(ctx);
  assert.equal(calls.length, 30);
  await bandcampReleasesSource.run(ctx);
  assert.equal(calls.length, 35);
  assert.deepEqual(new Set(calls.map(call => call.url)).size, 35);
});

test('releases include the artists the fan follows', async () => {
  const { fetch, calls } = fakeFetch({
    'bandcamp.com/testfan': fanPage,
    'following_bands': { followeers: [{ name: 'T', url_hints: { subdomain: 'tractata', custom_domain: null } }], more_available: false, last_token: 'z' },
    '/music': '<html><body></body></html>',
  });
  await bandcampReleasesSource.run(context({ bandcamp: { fan: 'testfan', followed: true } }, fetch));
  assert.ok(calls.some(call => call.url === 'https://tractata.bandcamp.com/music'));
});

test('final review: picking artists to check takes a constant number of cache reads', async () => {
  const artists = Array.from({ length: 300 }, (_, index) => `artist${index}`);
  const { fetch } = fakeFetch({ '/music': '<html><body></body></html>' });
  const ctx = context({ bandcamp: { artists, followed: false } }, fetch);
  let reads = 0;
  const cache = ctx.cache!;
  await bandcampReleasesSource.run({ ...ctx, cache: { get: key => { reads++; return cache.get(key); }, set: cache.set } });
  assert.ok(reads <= 3, `cache reads: ${reads}`);
});

test('final review: an artist page that fails is not retried every run', async () => {
  const { fetch, calls } = fakeFetch({ 'gone.bandcamp.com/music': 404, '/music': '<html><body></body></html>' });
  const ctx = context({ bandcamp: { artists: ['gone', ...Array.from({ length: 30 }, (_, index) => `a${index}`)], followed: false } }, fetch);
  await bandcampReleasesSource.run(ctx);
  await bandcampReleasesSource.run(ctx);
  assert.equal(calls.filter(call => call.url.startsWith('https://gone.bandcamp.com')).length, 1);
});

test('final review: an empty answer from a fan with items keeps the stored wishlist', async () => {
  const page = fanPage.replace('&quot;wishlist_data&quot;:{&quot;item_count&quot;:2}', '&quot;wishlist_data&quot;:{&quot;item_count&quot;:2},&quot;collection_data&quot;:{&quot;item_count&quot;:1}');
  const { fetch } = fakeFetch({ 'bandcamp.com/testfan': page, 'wishlist_items': { unexpected: true }, 'collection_items': { unexpected: true } });
  await assert.rejects(bandcampFanSource.run(context({ bandcamp: { fan: 'testfan' } }, fetch)), /no items/);
});
