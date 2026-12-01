import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildDeploy } from '../scripts/build.ts';

test('build writes the worker and a copy of sf.jsonc', async () => {
  const temp = mkdtempSync(join(tmpdir(), 'in-rotation-build-'));
  const dist = join(temp, 'dist');
  const out = join(temp, 'deploy');
  mkdirSync(join(dist, 'assets'), { recursive: true });
  writeFileSync(join(dist, 'index.html'), '<!doctype html>');
  writeFileSync(join(dist, '_redirects'), '/wishlist /index.html 200\n');
  mkdirSync(join(out, '.spacefast'), { recursive: true });
  writeFileSync(join(out, '.spacefast/space.json'), '{"space":"keep-me"}');
  await buildDeploy({ root: process.cwd(), dist, out });
  const worker = readFileSync(join(out, 'functions/api/[...path].js'), 'utf8');
  for (const name of ['GET', 'POST', 'DELETE']) assert.match(worker, new RegExp(`export\\s*\\{[^}]*\\b${name}\\b`));
  assert.ok(!worker.includes('node:sqlite'), 'the worker never bundles the local database');
  assert.ok(existsSync(join(out, 'index.html')));
  assert.ok(existsSync(join(out, '_redirects')));
  assert.ok(existsSync(join(out, '.spacefast/space.json')), 'CLI state survives a rebuild');
  assert.equal(readFileSync(join(out, 'sf.jsonc'), 'utf8'), readFileSync('sf.jsonc', 'utf8'), 'deploy/ carries the committed sf.jsonc');
});

function readJsonc(path: string) {
  return JSON.parse(readFileSync(path, 'utf8').split('\n').filter(line => !/^\s*\/\//.test(line)).join('\n'));
}

test('the committed sf.jsonc tells hosted builds how to build and serve the app', () => {
  const sf = readJsonc('sf.jsonc');
  assert.deepEqual(sf.build, { installCommand: 'npm ci --include=dev', buildCommand: 'npm run build', outputDirectory: 'deploy' });
  assert.deepEqual(sf.runtime, { kind: 'functions' });
  assert.deepEqual(sf.crons, [{ path: '/api/refresh', schedule: '2h' }]);
  assert.deepEqual(sf.access, { public: ['/**', '!/owner', '!/owner/**', '!/api/owner/**'] });
});

test('final review: an invalid feed config fails the build with every problem', async () => {
  const { checkFeedConfig } = await import('../scripts/build.ts');
  const { ConfigError } = await import('../config/schema.ts');
  const root = mkdtempSync(join(tmpdir(), 'in-rotation-config-'));
  mkdirSync(join(root, 'config'));
  writeFileSync(join(root, 'config/reference.config.ts'), 'export default {};\n');
  writeFileSync(join(root, 'my-feed.config.ts'), "export default { timezone: 'Mars/Base', concerts: { calendars: [{ name: 'x', url: 'ftp://a' }] } };\n");
  await assert.rejects(checkFeedConfig(root), (error: unknown) => error instanceof ConfigError && error.problems.length === 2);
  writeFileSync(join(root, 'my-feed.config.ts'), "export default { timezone: 'Europe/Lisbon' };\n");
  assert.equal((await checkFeedConfig(root)).timezone, 'Europe/Lisbon');
});
