import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import { resolveConfig, type FeedConfigInput } from './config/schema.ts';
import { feedFiles } from './scripts/feed-files.ts';
import { feedPlugin } from './scripts/vite-feed-plugin.ts';
import { handleApp } from './server/app.ts';
import { LocalDatabase } from './server/local-db.ts';
import type { FeedEnv } from './server/sources/types.ts';
import { fixtureFetch, seed } from './tests/fixtures/seed.ts';

// Local development only. The deployed API is the same handleApp, bundled by scripts/build.ts.
// SLEEVE_NOTES_FIXTURES=1 serves seeded in-memory data and makes no outside requests; a request
// header x-sleeve-notes-fixture picks a separate seeded database (name "empty" starts empty), and
// x-sleeve-notes-visitor: 1 (or SLEEVE_NOTES_VISITOR=1) answers owner routes as Spacefast does for a visitor.
function localApi(root: string, mode: string, origin: string): Plugin {
  const env = loadEnv(mode, root, '');
  const fixtures = Boolean(env.SLEEVE_NOTES_FIXTURES);
  const fixtureDbs = new Map<string, Promise<LocalDatabase>>();
  const fixtureDb = (name: string) => {
    if (!fixtureDbs.has(name)) fixtureDbs.set(name, (async () => { const db = new LocalDatabase(); if (name !== 'empty') await seed(db, new Date()); return db; })());
    return fixtureDbs.get(name)!;
  };
  return {
    name: 'sleeve-notes-local-api',
    configureServer(server: ViteDevServer) {
      const localDb = fixtures ? null : new LocalDatabase('.data/sleeve-notes.sqlite');
      server.httpServer?.once('close', () => localDb?.close());
      server.middlewares.use('/api', async (req, res) => {
        try {
          const header = (name: string) => { const value = req.headers[name]; return typeof value === 'string' ? value : undefined; };
          const path = '/api' + (req.url ?? '');
          if ((env.SLEEVE_NOTES_VISITOR || (fixtures && header('x-sleeve-notes-visitor'))) && path.startsWith('/api/owner')) {
            res.writeHead(403, { 'content-type': 'text/html' });
            res.end('<!doctype html><title>Sign in</title><p>This page is private.</p>');
            return;
          }
          const chunks: Buffer[] = [];
          let size = 0;
          for await (const chunk of req) {
            size += chunk.length;
            if (size > 16_384) { res.writeHead(413); res.end(); return; }
            chunks.push(Buffer.from(chunk));
          }
          const module = await server.ssrLoadModule(feedFiles(root).config) as { default: FeedConfigInput };
          const config = resolveConfig(module.default);
          const db = fixtures ? await fixtureDb(header('x-sleeve-notes-fixture') ?? 'default') : localDb!;
          const feedEnv: FeedEnv = {
            DB: db, LASTFM_API_KEY: fixtures ? 'fixture' : env.LASTFM_API_KEY, TICKETMASTER_API_KEY: env.TICKETMASTER_API_KEY,
            INSTAGRAM_ACCESS_TOKEN: env.INSTAGRAM_ACCESS_TOKEN, INSTAGRAM_USER_ID: env.INSTAGRAM_USER_ID, INSTAGRAM_GRAPH_VERSION: env.INSTAGRAM_GRAPH_VERSION,
            DISCOGS_TOKEN: env.DISCOGS_TOKEN, ANTHROPIC_API_KEY: env.ANTHROPIC_API_KEY, ANTHROPIC_MODEL: env.ANTHROPIC_MODEL,
          };
          const headers = Object.fromEntries(Object.entries(req.headers).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
          const response = await handleApp(new Request(origin + path, { method: req.method, headers, ...(chunks.length ? { body: Buffer.concat(chunks) } : {}) }), feedEnv, config, fixtures ? { fetch: fixtureFetch } : {});
          res.writeHead(response.status, Object.fromEntries(response.headers));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (error) {
          server.config.logger.error(String(error instanceof Error ? error.stack : error));
          res.writeHead(500, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ error: 'internal_error' }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const root = process.cwd();
  const port = Number(process.env.PORT ?? 5173);
  return { plugins: [react(), feedPlugin(root), localApi(root, mode, `http://127.0.0.1:${port}`)], server: { port, strictPort: true } };
});
