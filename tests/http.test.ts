import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getJson, getText, mapLimit, SourceError } from '../server/sources/http.ts';
import { htmlToText, isMuted } from '../server/sources/text.ts';
import { fakeFetch } from './support.ts';

test('getJson sends the sleeve notes user agent', async () => {
  const { fetch, calls } = fakeFetch({ 'example.com': { ok: true } });
  assert.deepEqual(await getJson(fetch, 'https://example.com/a'), { ok: true });
  const headers = new Headers(calls[0].init?.headers);
  assert.match(headers.get('user-agent') ?? '', /^sleeve-notes\//);
  assert.ok(calls[0].init?.signal, 'requests carry a timeout signal');
});

test('a 429 throws a SourceError with the status', async () => {
  const { fetch } = fakeFetch({ 'example.com': 429 });
  await assert.rejects(getText(fetch, 'https://example.com/a'), (error: unknown) => error instanceof SourceError && error.status === 429);
});

test('invalid JSON throws a SourceError', async () => {
  const { fetch } = fakeFetch({ 'example.com': 'not json' });
  await assert.rejects(getJson(fetch, 'https://example.com/a'), SourceError);
});

test('mapLimit runs at most the limit at once and keeps order', async () => {
  let running = 0;
  let peak = 0;
  const results = await mapLimit([30, 10, 20, 5], 2, async (ms) => {
    running++;
    peak = Math.max(peak, running);
    await new Promise(resolve => setTimeout(resolve, ms));
    running--;
    if (ms === 20) throw new Error('twenty');
    return ms * 2;
  });
  assert.equal(peak, 2);
  assert.deepEqual(results.map(result => result.status === 'fulfilled' ? result.value : 'rejected'), [60, 20, 'rejected', 10]);
});

test('htmlToText keeps paragraphs and line breaks', () => {
  assert.equal(htmlToText('<p>Out now &amp; on tour</p><p>Line<br>two</p>'), 'Out now & on tour\n\nLine\ntwo');
  assert.equal(htmlToText('<p>A <a href="https://x">link</a> &lt;3 &#127927;</p>'), 'A link <3 🎷');
  assert.equal(htmlToText(''), '');
});

test('isMuted matches whole words and phrases', () => {
  assert.equal(isMuted('New merch drop!', ['merch']), true);
  assert.equal(isMuted('Merchandise', ['merch']), false);
  assert.equal(isMuted('Tickets on sale now', ['on sale']), true);
  assert.equal(isMuted('Anything', []), false);
});
