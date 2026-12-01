import { copyFile, cp, mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, type Plugin } from 'esbuild';
import { resolveConfig, type FeedConfig, type FeedConfigInput } from '../config/schema.ts';
import { feedFiles } from './feed-files.ts';
import { feedConfigModule } from './vite-feed-plugin.ts';

function feedConfigPlugin(root: string): Plugin {
  return {
    name: 'in-rotation-feed-config',
    setup(builder) {
      builder.onResolve({ filter: /^virtual:feed-config$/ }, () => ({ path: 'feed-config', namespace: 'in-rotation' }));
      builder.onLoad({ filter: /.*/, namespace: 'in-rotation' }, () => ({ contents: feedConfigModule(root), loader: 'ts', resolveDir: root }));
    },
  };
}

/**
 * Loads the config this build will use and resolves it, so a mistake fails the build with every
 * problem listed instead of publishing a blank page. Throws ConfigError.
 */
export async function checkFeedConfig(root: string): Promise<FeedConfig> {
  const url = pathToFileURL(feedFiles(root).config);
  url.searchParams.set('check', String(Date.now())); // a fresh load each time, not a cached module
  const module = await import(url.href) as { default: FeedConfigInput };
  return resolveConfig(module.default);
}

/** Turns a Vite build in `dist` into the folder Spacefast publishes: static files, the API worker and a copy of sf.jsonc. */
export async function buildDeploy({ root, dist = join(root, 'dist'), out = join(root, 'deploy') }: { root: string; dist?: string; out?: string }): Promise<void> {
  await checkFeedConfig(root);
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
  // The runtime, cron and access rules live in the committed sf.jsonc, which hosted builds read too.
  await copyFile(join(root, 'sf.jsonc'), join(out, 'sf.jsonc'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.cwd();
  try {
    await buildDeploy({ root });
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
  console.log(`Built deploy/ with ${feedFiles(root).usingReference ? 'the reference feed config' : 'my-feed.config.ts'}.`);
}
