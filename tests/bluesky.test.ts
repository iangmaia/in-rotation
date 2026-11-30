import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blueskySource, mapBlueskyPost } from '../server/sources/bluesky.ts';
import { context, fakeFetch } from './support.ts';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/bluesky-author-feed.json', import.meta.url), 'utf8'));
const [images, link, repost, video] = fixture.feed;

test('a post with only images keeps both images and empty text', () => {
  const item = mapBlueskyPost(images)!;
  assert.equal(item.text, '');
  assert.deepEqual(item.media, [
    { url: 'https://cdn.bsky.app/img/feed_fullsize/plain/1.jpg', alt: 'Front cover' },
    { url: 'https://cdn.bsky.app/img/feed_fullsize/plain/2.jpg', alt: '' },
  ]);
  assert.equal(item.id, 'bluesky:at://did:plc:label/app.bsky.feed.post/3kimages');
  assert.equal(item.url, 'https://bsky.app/profile/ok.bsky.social/post/3kimages');
  assert.equal(item.at, '2026-11-29T10:00:00.000Z');
  assert.deepEqual(item.author, { name: 'Okay Records', handle: 'ok.bsky.social', avatar: 'https://cdn.bsky.app/img/avatar/plain/ok.jpg' });
  assert.equal(item.source, 'bluesky');
  assert.equal(item.kind, 'post');
});

test('an external embed becomes a link card', () => {
  const item = mapBlueskyPost(link)!;
  assert.equal(item.text, 'New record out Friday 🎷');
  assert.deepEqual(item.link, { url: 'https://okay.bandcamp.com/album/new', title: 'New by Okay', image: 'https://cdn.bsky.app/img/feed_thumbnail/plain/card.jpg' });
  assert.equal(item.author.avatar, null);
});

test('a video shows its thumbnail', () => {
  assert.deepEqual(mapBlueskyPost(video)!.media, [{ url: 'https://video.bsky.app/thumb.jpg', alt: 'Studio session' }]);
});

test('reposts are left out', () => {
  assert.equal(mapBlueskyPost(repost), null);
});

test('one missing account does not stop the others', async () => {
  const { fetch, calls } = fakeFetch({ 'actor=gone.bsky.social': 400, 'actor=ok.bsky.social': fixture });
  const result = await blueskySource.run(context({ bluesky: ['gone.bsky.social', 'ok.bsky.social'], mute: ['merch'] }, fetch));
  assert.deepEqual(result.errors, ['gone.bsky.social: 400']);
  assert.deepEqual(result.items.map(item => item.id.split('/').pop()), ['3kimages', '3klink', '3kvideo']);
  assert.ok(calls[1].url.startsWith('https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=ok.bsky.social&limit=30&filter=posts_no_replies'));
});

test('bluesky is enabled only with accounts', () => {
  const { fetch } = fakeFetch({});
  assert.equal(blueskySource.enabled(context({}, fetch)), false);
  assert.equal(blueskySource.enabled(context({ bluesky: ['a.bsky.social'] }, fetch)), true);
});
