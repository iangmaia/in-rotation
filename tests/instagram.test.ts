import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { instagramSource, mapInstagramMedia } from '../server/sources/instagram.ts';
import { context, fakeFetch } from './support.ts';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/instagram-business-discovery.json', import.meta.url), 'utf8'));
const [image, video, carousel] = fixture.business_discovery.media.data;
const account = { username: 'okayrecords', name: 'Okay Records', avatar: 'https://scontent.cdninstagram.com/okay.jpg' };
const env = { INSTAGRAM_ACCESS_TOKEN: 'token-123', INSTAGRAM_USER_ID: '17841400000000000' };

test('images and carousels use media_url, videos their thumbnail', () => {
  assert.deepEqual(mapInstagramMedia(image, account).media, [{ url: 'https://scontent.cdninstagram.com/1801.jpg', alt: '' }]);
  assert.deepEqual(mapInstagramMedia(video, account).media, [{ url: 'https://scontent.cdninstagram.com/1802.jpg', alt: '' }]);
  assert.deepEqual(mapInstagramMedia(carousel, account).media, [{ url: 'https://scontent.cdninstagram.com/1803.jpg', alt: '' }]);
});

test('caption, permalink, id and time are mapped', () => {
  const item = mapInstagramMedia(image, account);
  assert.equal(item.text, 'Pressing plant visit. Out in March.');
  assert.equal(item.url, 'https://www.instagram.com/p/AAA/');
  assert.equal(item.id, 'instagram:1801');
  assert.equal(item.at, '2026-11-29T15:00:00.000Z');
  assert.deepEqual(item.author, { name: 'Okay Records', handle: 'okayrecords', avatar: 'https://scontent.cdninstagram.com/okay.jpg' });
  assert.equal(mapInstagramMedia(carousel, account).text, '');
});

test('instagramSource asks Business Discovery for each account', async () => {
  const { fetch, calls } = fakeFetch({ 'username(gone)': 400, 'username(okayrecords)': fixture });
  const result = await instagramSource.run(context({ instagram: ['gone', 'okayrecords'] }, fetch, env));
  const url = decodeURIComponent(calls[1].url);
  assert.ok(url.startsWith('https://graph.facebook.com/v24.0/17841400000000000?fields=business_discovery.username(okayrecords){username,name,profile_picture_url,media.limit(12){id,caption,media_type,media_url,thumbnail_url,permalink,timestamp}}'), url);
  assert.ok(url.includes('access_token=token-123'));
  assert.equal(result.items.length, 3);
  assert.deepEqual(result.errors, ['gone: 400']);
});

test('instagramSource honours INSTAGRAM_GRAPH_VERSION', async () => {
  const { fetch, calls } = fakeFetch({ 'graph.facebook.com': fixture });
  await instagramSource.run(context({ instagram: ['okayrecords'] }, fetch, { ...env, INSTAGRAM_GRAPH_VERSION: 'v25.0' }));
  assert.ok(calls[0].url.startsWith('https://graph.facebook.com/v25.0/'));
});

test('instagram needs the token, the user id and an account', () => {
  const { fetch } = fakeFetch({});
  assert.equal(instagramSource.enabled(context({ instagram: ['okayrecords'] }, fetch)), false);
  assert.equal(instagramSource.enabled(context({ instagram: ['okayrecords'] }, fetch, { INSTAGRAM_ACCESS_TOKEN: 'x' })), false);
  assert.equal(instagramSource.enabled(context({}, fetch, env)), false);
  assert.equal(instagramSource.enabled(context({ instagram: ['okayrecords'] }, fetch, env)), true);
});
