import { test } from 'node:test';
import assert from 'node:assert/strict';
import { showReferenceBanner } from '../src/reference.ts';

test('the banner shows on a copy still using the reference feed', () => {
  assert.equal(showReferenceBanner(true, 'https://my-feed.view.fast', 'https://sleeve-notes.view.fast'), true);
  assert.equal(showReferenceBanner(true, 'http://127.0.0.1:5173', 'https://sleeve-notes.view.fast'), true);
});

test('the banner hides on the reference site and on customized copies', () => {
  assert.equal(showReferenceBanner(true, 'https://sleeve-notes.view.fast', 'https://sleeve-notes.view.fast/'), false);
  assert.equal(showReferenceBanner(false, 'https://my-feed.view.fast', 'https://sleeve-notes.view.fast'), false);
  assert.equal(showReferenceBanner(true, 'https://my-feed.view.fast', ''), false, 'no reference URL configured, nothing to compare');
});
