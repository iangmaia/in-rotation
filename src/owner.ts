import { useEffect, useState } from 'react';
import { getOwnerSession } from './api.ts';

let cached: Promise<boolean> | null = null;

/** null while checking, then whether this visitor is the feed's owner. Checked once per page load. */
export function useOwner(): boolean | null {
  const [owner, setOwner] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    (cached ??= getOwnerSession()).then(value => { if (alive) setOwner(value); });
    return () => { alive = false; };
  }, []);
  return owner;
}
