import { test } from 'node:test';
import assert from 'node:assert/strict';
import { showReferenceBanner } from '../src/reference.ts';

test('the banner shows on a copy still using the reference feed', () => {
  assert.equal(showReferenceBanner(true, 'https://my-feed.space.fast', 'https://in-rotation.space.fast'), true);
  assert.equal(showReferenceBanner(true, 'http://127.0.0.1:5173', 'https://in-rotation.space.fast'), true);
});

test('the banner hides on the reference site and on customized copies', () => {
  assert.equal(showReferenceBanner(true, 'https://in-rotation.space.fast', 'https://in-rotation.space.fast/'), false);
  assert.equal(showReferenceBanner(false, 'https://my-feed.space.fast', 'https://in-rotation.space.fast'), false);
  assert.equal(showReferenceBanner(true, 'https://my-feed.space.fast', ''), false, 'no reference URL configured, nothing to compare');
});
