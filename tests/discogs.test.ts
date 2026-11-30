import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { discogsSource, mapDiscogsWant } from '../server/sources/discogs.ts';
import { context, fakeFetch } from './support.ts';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/discogs-wants.json', import.meta.url), 'utf8'));

test('mapDiscogsWant cleans artist names and maps the release', () => {
  assert.deepEqual(mapDiscogsWant(fixture.wants[0]), {
    id: 'discogs:want:1001', source: 'discogs', kind: 'wish', at: '2026-11-30T20:02:27.000Z', url: 'https://www.discogs.com/release/1001',
    artist: 'Baden Powell, Vinicius De Moraes', title: 'Os Afro-Sambas', image: 'https://i.discogs.com/cover1001.jpeg',
  });
  const nara = mapDiscogsWant(fixture.wants[1]);
  assert.equal(nara.artist, 'Nara Leão');
  assert.equal(nara.image, null, 'the spacer placeholder is no image');
});

test('discogsSource pages the wantlist and replaces wishes', async () => {
  const page = (n: number, pages: number) => ({ ...fixture, pagination: { ...fixture.pagination, page: n, pages } });
  const { fetch, calls } = fakeFetch({ 'page=1': page(1, 5), 'page=2': page(2, 5), 'page=3': page(3, 5) });
  const result = await discogsSource.run(context({ discogs: 'digger' }, fetch));
  assert.deepEqual(calls.map(call => call.url), [1, 2, 3].map(n => `https://api.discogs.com/users/digger/wants?per_page=100&page=${n}&sort=added&sort_order=desc`));
  assert.deepEqual(result.replaceKinds, ['wish']);
  assert.equal(new Headers(calls[0].init?.headers).get('authorization'), null);
});

test('discogsSource stops at the last page and sends a token when set', async () => {
  const { fetch, calls } = fakeFetch({ 'page=1': fixture });
  const result = await discogsSource.run(context({ discogs: 'digger' }, fetch, { DISCOGS_TOKEN: 'secret' }));
  assert.equal(calls.length, 1);
  assert.equal(result.items.length, 2);
  assert.equal(new Headers(calls[0].init?.headers).get('authorization'), 'Discogs token=secret');
});

test('an artist listed twice, as with translated names, shows once', () => {
  const want = { id: 1, date_added: '2026-11-30T12:00:00-08:00', basic_information: { id: 1, title: 'Urge', artists: [{ name: 'Ted Curson Quartet', anv: '', join: '=' }, { name: 'Ted Curson Quartet', anv: 'テッド・カーソン・カルテット', join: '' }] } };
  assert.equal(mapDiscogsWant(want).artist, 'Ted Curson Quartet');
});
