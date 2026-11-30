import { existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Picks the files a build uses. A fork's own `my-feed.config.ts` and
 * `my-theme.css` win; upstream never ships either file, so syncing a fork
 * never conflicts on them.
 */
export function feedFiles(root: string): { config: string; theme: string; usingReference: boolean } {
  const customConfig = join(root, 'my-feed.config.ts');
  const customTheme = join(root, 'my-theme.css');
  const usingReference = !existsSync(customConfig);
  return {
    config: usingReference ? join(root, 'config/reference.config.ts') : customConfig,
    theme: existsSync(customTheme) ? customTheme : join(root, 'config/empty-theme.css'),
    usingReference,
  };
}
