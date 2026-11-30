import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mapMastodonStatus, mastodonSource, parseMastodonAccount } from '../server/sources/mastodon.ts';
import { context, fakeFetch } from './support.ts';

const statuses = JSON.parse(readFileSync(new URL('./fixtures/mastodon-statuses.json', import.meta.url), 'utf8'));

test('parseMastodonAccount reads both forms', () => {
  assert.deepEqual(parseMastodonAccount('@band@mastodon.social'), { user: 'band', instance: 'mastodon.social' });
  assert.deepEqual(parseMastodonAccount('band@mastodon.social'), { user: 'band', instance: 'mastodon.social' });
  assert.equal(parseMastodonAccount('band'), null);
  assert.equal(parseMastodonAccount('@band@'), null);
});

test('mapMastodonStatus turns HTML into text and keeps media and cards', () => {
  const item = mapMastodonStatus(statuses[0]);
  assert.equal(item.text, 'Tour dates are up & tickets on sale Friday.\n\nSee you there\nLisbon first');
  assert.deepEqual(item.media, [{ url: 'https://files.mastodon.social/poster_small.jpg', alt: 'Tour poster' }]);
  assert.deepEqual(item.link, { url: 'https://band.example/tour', title: 'Tour 2027', image: 'https://band.example/card.jpg' });
  assert.equal(item.url, 'https://mastodon.social/@band/111');
  assert.equal(item.id, 'mastodon:https://mastodon.social/@band/111');
  assert.equal(item.at, '2026-11-29T18:00:00.000Z');
  assert.deepEqual(item.author, { name: 'The Band', handle: '@band@mastodon.social', avatar: 'https://files.mastodon.social/avatar.png' });
});

test('an account with no display name shows its handle', () => {
  const item = mapMastodonStatus(statuses[1]);
  assert.equal(item.author.name, '@band@mastodon.social');
  assert.equal(item.link, null);
});

test('mastodonSource looks the account up, then reads its statuses', async () => {
  const { fetch, calls } = fakeFetch({ '/api/v1/accounts/lookup?acct=band': { id: '42' }, '/api/v1/accounts/42/statuses': statuses });
  const result = await mastodonSource.run(context({ mastodon: ['@band@mastodon.social', 'nobody'] }, fetch));
  assert.equal(calls[0].url, 'https://mastodon.social/api/v1/accounts/lookup?acct=band');
  assert.equal(calls[1].url, 'https://mastodon.social/api/v1/accounts/42/statuses?exclude_replies=true&exclude_reblogs=true&limit=30');
  assert.equal(result.items.length, 2);
  assert.deepEqual(result.errors, ['nobody: not an account like @name@server']);
});
