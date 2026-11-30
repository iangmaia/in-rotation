import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConfigError, DEFAULT_CONFIG, resolveConfig } from '../config/schema.ts';
import { feedFiles } from '../scripts/feed-files.ts';

test('resolveConfig fills defaults', () => {
  const config = resolveConfig({});
  assert.deepEqual(config, DEFAULT_CONFIG);
  assert.deepEqual(config.bluesky, []);
  assert.deepEqual(config.mastodon, []);
  assert.deepEqual(config.instagram, []);
  assert.deepEqual(config.mute, []);
  assert.equal(config.lastfm.user, null);
  assert.equal(config.lastfm.minTracks, 3);
  assert.equal(config.discogs, null);
  assert.equal(config.bandcamp.fan, null);
  assert.equal(config.bandcamp.followed, true);
  assert.deepEqual(config.bandcamp.artists, []);
  assert.deepEqual(config.concerts.calendars, []);
  assert.deepEqual(config.concerts.ticketmaster.artists, []);
  assert.equal(config.concerts.ticketmaster.lastfmTopArtists, 30);
  assert.equal(config.concerts.ticketmaster.countryCode, null);
  assert.equal(config.concerts.publicCalendar, false);
  assert.equal(config.makeYourOwn, true);
  assert.equal(config.timezone, 'UTC');
  assert.equal(config.site.title, 'sleeve notes');
  assert.equal(config.site.wordmark, 'sleeve notes.');
});

test('arrays replace rather than merge', () => {
  assert.deepEqual(resolveConfig({ bluesky: ['a.bsky.social'] }).bluesky, ['a.bsky.social']);
  assert.deepEqual(resolveConfig({ concerts: { ticketmaster: { artists: ['Nala Sinephro'] } } }).concerts.ticketmaster.artists, ['Nala Sinephro']);
});

test('nested values merge onto defaults', () => {
  const config = resolveConfig({ lastfm: { user: 'iangmaia' }, site: { title: 'my notes' } });
  assert.equal(config.lastfm.user, 'iangmaia');
  assert.equal(config.lastfm.minTracks, 3);
  assert.equal(config.site.title, 'my notes');
  assert.equal(config.site.wordmark, 'sleeve notes.');
});

test('invalid values are reported together', () => {
  assert.throws(
    () => resolveConfig({ timezone: 'Mars/Base', lastfm: { minTracks: 0 }, concerts: { calendars: [{ name: 'x', url: 'ftp://a' }] } }),
    (error: unknown) => {
      assert.ok(error instanceof ConfigError);
      assert.equal(error.problems.length, 3);
      assert.match(error.problems[0], /^timezone/);
      assert.match(error.problems[1], /^lastfm\.minTracks/);
      assert.match(error.problems[2], /^concerts\.calendars\[0\]\.url/);
      return true;
    },
  );
});

test('calendar URLs may be https, http or webcal', () => {
  const calendars = [
    { name: 'a', url: 'https://example.com/a.ics' },
    { name: 'b', url: 'http://example.com/b.ics' },
    { name: 'c', url: 'webcal://example.com/c.ics' },
  ];
  assert.deepEqual(resolveConfig({ concerts: { calendars } }).concerts.calendars, calendars);
});

test('feedFiles prefers the fork\'s files', () => {
  const root = mkdtempSync(join(tmpdir(), 'sleeve-notes-'));
  mkdirSync(join(root, 'config'));
  writeFileSync(join(root, 'config/reference.config.ts'), 'export default {};\n');
  writeFileSync(join(root, 'config/empty-theme.css'), '');
  const reference = feedFiles(root);
  assert.equal(reference.usingReference, true);
  assert.equal(reference.config, join(root, 'config/reference.config.ts'));
  assert.ok(reference.theme.endsWith(join('config', 'empty-theme.css')));

  writeFileSync(join(root, 'my-feed.config.ts'), 'export default {};\n');
  writeFileSync(join(root, 'my-theme.css'), ':root {}\n');
  const fork = feedFiles(root);
  assert.equal(fork.usingReference, false);
  assert.equal(fork.config, join(root, 'my-feed.config.ts'));
  assert.equal(fork.theme, join(root, 'my-theme.css'));
});

test('a fork may add only a theme', () => {
  const root = mkdtempSync(join(tmpdir(), 'sleeve-notes-'));
  mkdirSync(join(root, 'config'));
  writeFileSync(join(root, 'config/reference.config.ts'), 'export default {};\n');
  writeFileSync(join(root, 'config/empty-theme.css'), '');
  writeFileSync(join(root, 'my-theme.css'), ':root {}\n');
  const files = feedFiles(root);
  assert.equal(files.usingReference, true);
  assert.equal(files.theme, join(root, 'my-theme.css'));
});

test('feedPlugin serves the chosen config and theme as virtual modules', async () => {
  const { feedPlugin } = await import('../scripts/vite-feed-plugin.ts');
  const root = mkdtempSync(join(tmpdir(), 'sleeve-notes-'));
  mkdirSync(join(root, 'config'));
  writeFileSync(join(root, 'config/reference.config.ts'), 'export default {};\n');
  writeFileSync(join(root, 'config/empty-theme.css'), '');
  writeFileSync(join(root, 'package.json'), '{"version":"9.8.7"}');
  const plugin = feedPlugin(root);
  const resolveId = plugin.resolveId as (id: string) => string | undefined;
  const load = plugin.load as (id: string) => string | undefined;
  const configId = resolveId('virtual:feed-config');
  assert.ok(configId);
  const code = load(configId)!;
  assert.match(code, /reference\.config\.ts/);
  assert.match(code, /usingReference = true/);
  assert.match(code, /version = "9\.8\.7"/);
  assert.equal(resolveId('virtual:feed-theme'), join(root, 'config/empty-theme.css'));
  assert.equal(resolveId('react'), undefined);
});

test('the reference and example configs are valid', async () => {
  const reference = resolveConfig((await import('../config/reference.config.ts')).default);
  assert.equal(reference.lastfm.user, 'iangmaia');
  assert.equal(reference.discogs, 'iangmaia');
  assert.equal(reference.bandcamp.fan, 'iangmaia');
  assert.equal(reference.timezone, 'Europe/Amsterdam');
  const example = resolveConfig((await import('../my-feed.config.example.ts')).default);
  assert.equal(example.lastfm.user, null);
});
