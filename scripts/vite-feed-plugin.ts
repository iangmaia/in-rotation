import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { feedFiles } from './feed-files.ts';

const CONFIG_ID = 'virtual:feed-config';
const THEME_ID = 'virtual:feed-theme';
const RESOLVED_CONFIG_ID = '\0' + CONFIG_ID;

/** The module behind `virtual:feed-config`, shared by the Vite plugin and the worker build. */
export function feedConfigModule(root: string): string {
  const files = feedFiles(root);
  const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string };
  return [
    `import input from ${JSON.stringify(files.config)};`,
    `import { resolveConfig } from ${JSON.stringify(join(root, 'config/schema.ts'))};`,
    'export const config = resolveConfig(input);',
    `export const usingReference = ${files.usingReference};`,
    `export const version = ${JSON.stringify(version)};`,
  ].join('\n');
}

/** Resolves `virtual:feed-config` and `virtual:feed-theme` to the files this build uses. */
export function feedPlugin(root: string): Plugin {
  return {
    name: 'sleeve-notes-feed',
    resolveId(id: string) {
      if (id === CONFIG_ID) return RESOLVED_CONFIG_ID;
      if (id === THEME_ID) return feedFiles(root).theme;
      return undefined;
    },
    load(id: string) {
      return id === RESOLVED_CONFIG_ID ? feedConfigModule(root) : undefined;
    },
  };
}
