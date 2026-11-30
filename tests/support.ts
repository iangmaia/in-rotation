import { resolveConfig, type FeedConfigInput } from '../config/schema.ts';
import { LocalDatabase } from '../server/local-db.ts';
import { cacheGet, cacheSet, existingIds } from '../server/items.ts';
import type { Fetcher } from '../server/sources/http.ts';
import type { FeedEnv, SourceContext } from '../server/sources/types.ts';

export interface Call { url: string; init?: RequestInit }
type Route = unknown | ((url: string, init?: RequestInit) => Response | Promise<Response>);

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/**
 * A fetch that answers from a table: the first key contained in the URL wins.
 * A function route builds its own Response; a number is a bare status; a string is text; anything else is JSON.
 * Unmatched URLs answer 404 so a test never reaches the network.
 */
export function fakeFetch(routes: Record<string, Route>): { fetch: Fetcher; calls: Call[] } {
  const calls: Call[] = [];
  const fetch: Fetcher = async (url, init) => {
    calls.push({ url, init });
    const key = Object.keys(routes).find(pattern => url.includes(pattern));
    if (key === undefined) return new Response('not found', { status: 404 });
    const route = routes[key];
    if (typeof route === 'function') return (route as (url: string, init?: RequestInit) => Response | Promise<Response>)(url, init);
    if (typeof route === 'number') return new Response(String(route), { status: route });
    if (typeof route === 'string') return new Response(route, { status: 200 });
    return json(route);
  };
  return { fetch, calls };
}

/** A source context over an in-memory database, with the database-backed helpers refresh would provide. */
export function context(config: FeedConfigInput, fetch: Fetcher, env: Partial<FeedEnv> = {}, now = new Date('2026-11-30T12:00:00.000Z')): SourceContext {
  const DB = env.DB ?? new LocalDatabase();
  return {
    config: resolveConfig(config), env: { ...env, DB }, fetch, now,
    knownIds: ids => existingIds(DB, ids),
    cache: { get: key => cacheGet(DB, key, now), set: (key, value, ttlMs) => cacheSet(DB, key, value, ttlMs, now) },
  };
}
