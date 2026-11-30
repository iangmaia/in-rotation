/** Auto follows the system setting. index.html applies a saved choice before first paint; keep the two in step. */
export type Theme = 'auto' | 'light' | 'dark';
export const themeKey = 'sleeve-notes:theme';
const paper = { light: '#f4f1ea', dark: '#121211' };
type ThemeStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function browserStorage(): ThemeStorage | null {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export function readTheme(storage: ThemeStorage | null = browserStorage()): Theme {
  try {
    const saved = storage?.getItem(themeKey);
    return saved === 'light' || saved === 'dark' ? saved : 'auto';
  } catch { return 'auto'; }
}

export function setTheme(theme: Theme, doc: Document = document, storage: ThemeStorage | null = browserStorage()) {
  try { if (theme === 'auto') storage?.removeItem(themeKey); else storage?.setItem(themeKey, theme); }
  catch { /* Storage is only a convenience; the choice still applies to this page. */ }
  if (theme === 'auto') delete doc.documentElement.dataset.theme;
  else doc.documentElement.dataset.theme = theme;
  // Under Auto each meta keeps its own scheme's paper; a chosen theme paints both.
  for (const meta of Array.from(doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'))) {
    meta.content = theme === 'auto' ? paper[meta.media.includes('dark') ? 'dark' : 'light'] : paper[theme];
  }
}
