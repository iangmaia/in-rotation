import { cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, type Plugin } from 'esbuild';
import { feedFiles } from './feed-files.ts';
import { feedConfigModule } from './vite-feed-plugin.ts';

/** Paths a visitor can open. Everything under /owner stays with the Space's team. */
export const PUBLIC_PATHS = ['/**', '!/owner', '!/owner/**', '!/api/owner/**'];

function feedConfigPlugin(root: string): Plugin {
  return {
    name: 'sleeve-notes-feed-config',
    setup(builder) {
      builder.onResolve({ filter: /^virtual:feed-config$/ }, () => ({ path: 'feed-config', namespace: 'sleeve-notes' }));
      builder.onLoad({ filter: /.*/, namespace: 'sleeve-notes' }, () => ({ contents: feedConfigModule(root), loader: 'ts', resolveDir: root }));
    },
  };
}

/** Turns a Vite build in `dist` into the folder Spacefast publishes: static files, the API worker and sf.jsonc. */
export async function buildDeploy({ root, dist = join(root, 'dist'), out = join(root, 'deploy') }: { root: string; dist?: string; out?: string }): Promise<void> {
  await mkdir(out, { recursive: true });
  // Keep the CLI's .spacefast state between builds; everything else is regenerated.
  for (const name of await readdir(out)) if (name !== '.spacefast') await rm(join(out, name), { recursive: true, force: true });
  await cp(dist, out, { recursive: true });
  await mkdir(join(out, 'functions/api'), { recursive: true });
  // Spacefast finds a route module's methods by scanning its exports, so the bundle is not minified onto one line.
  await build({
    entryPoints: [join(root, 'server/function.ts')], outfile: join(out, 'functions/api/[...path].js'),
    bundle: true, format: 'esm', platform: 'browser', target: 'es2022', logLevel: 'warning', plugins: [feedConfigPlugin(root)],
  });
  const sf = { name: 'sleeve-notes', runtime: { kind: 'functions' }, crons: [{ path: '/api/refresh', schedule: '2h' }], access: { public: PUBLIC_PATHS } };
  await writeFile(join(out, 'sf.jsonc'), JSON.stringify(sf, null, 2) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.cwd();
  await buildDeploy({ root });
  console.log(`Built deploy/ with ${feedFiles(root).usingReference ? 'the reference feed config' : 'my-feed.config.ts'}.`);
}
