import { useCallback, useEffect, useState } from 'react';

export type Path = '/' | '/wishlist' | '/concerts' | '/make-your-own' | '/owner';
const PATHS: Path[] = ['/', '/wishlist', '/concerts', '/make-your-own', '/owner'];

export function toPath(pathname: string): Path {
  const clean = pathname.replace(/\/+$/, '') || '/';
  return (PATHS as string[]).includes(clean) ? clean as Path : '/';
}

/** The current page, from the address bar, with History API navigation. */
export function useRoute(): { path: Path; navigate(path: string): void } {
  const [path, setPath] = useState<Path>(() => toPath(location.pathname));
  useEffect(() => {
    const onPop = () => setPath(toPath(location.pathname));
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, []);
  const navigate = useCallback((next: string) => {
    if (next !== location.pathname) history.pushState(null, '', next);
    setPath(toPath(next));
    scrollTo({ top: 0 });
  }, []);
  return { path, navigate };
}
