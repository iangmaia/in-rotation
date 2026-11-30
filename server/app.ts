import packageJson from '../package.json' with { type: 'json' };
import type { FeedConfig } from '../config/schema.ts';
import { groupConcerts, isUpcoming } from '../shared/concerts.ts';
import type { ConcertItem, ItemKind, NowPlaying, SavedEvent } from '../shared/types.ts';
import { toIcs } from './ics-export.ts';
import {
  cacheGet, cacheSet, calendarToken, deleteEvent, dismiss, dismissedIds, getItem, listEvents, listItems, listRuns, saveEvent,
} from './items.ts';
import { refresh } from './refresh.ts';
import type { Fetcher } from './sources/http.ts';
import { SOURCES } from './sources/index.ts';
import { fetchRecentTracks, nowPlayingFrom } from './sources/lastfm.ts';
import type { FeedEnv, Source, SourceContext } from './sources/types.ts';

// Owner routes (/api/owner/*) are kept private by Spacefast's path access rules
// (deploy/sf.jsonc), so this worker never checks who is asking. It only insists
// that owner writes come from this site as JSON, so another site can't post them.

export interface AppDeps { fetch?: Fetcher; now?: () => Date; sources?: Source[] }

const FEED_KINDS: ItemKind[] = ['post', 'release', 'listen', 'wish', 'collected'];
const HOUR = 3600_000;
const MAX_BODY = 8192;

class HttpError extends Error {
  constructor(readonly status: number, readonly body: Record<string, unknown>) { super(String(body.error)); }
}

function json(body: unknown, status = 200, cache = 'no-store'): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache } });
}

// Concerts are not cached: the owner's saves and hides must show on the next load.
const PUBLIC_CACHE = 'public, max-age=60';

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  let host: string;
  try { host = new URL(origin).host; } catch { return false; }
  // Behind a proxy the worker may see another host in request.url; trust the forwarded host too.
  const hosts = [new URL(request.url).host, request.headers.get('x-forwarded-host'), request.headers.get('host')].filter(Boolean);
  return hosts.includes(host);
}

async function ownerBody(request: Request): Promise<Record<string, unknown>> {
  if (!sameOrigin(request) || !(request.headers.get('content-type') ?? '').includes('application/json')) throw new HttpError(403, { error: 'forbidden' });
  const text = await request.text();
  if (text.length > MAX_BODY) throw new HttpError(413, { error: 'too_large' });
  try {
    const body = JSON.parse(text || '{}');
    if (typeof body === 'object' && body !== null && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch { /* fall through */ }
  throw new HttpError(400, { error: 'invalid', problems: ['The body must be a JSON object.'] });
}

function randomId(): string {
  return 'ev_' + Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16).padStart(2, '0')).join('');
}

function text(value: unknown, max: number, field: string, problems: string[]): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > max) { problems.push(`${field} must be text of at most ${max} characters.`); return null; }
  return value.trim() || null;
}

/** A manual event from the owner's form, or the list of what's wrong with it. */
function manualEvent(body: Record<string, unknown>, now: Date): SavedEvent | { problems: string[] } {
  const problems: string[] = [];
  const artists = Array.isArray(body.artists) && body.artists.every(artist => typeof artist === 'string' && artist.length <= 200) && body.artists.length <= 10
    ? (body.artists as string[]).map(artist => artist.trim()).filter(Boolean) : (body.artists === undefined ? [] : (problems.push('artists must be a list of up to 10 names.'), []));
  const title = text(body.title, 200, 'title', problems) ?? (artists.length ? artists.join(', ') : null);
  if (!title) problems.push('title or artists is required.');
  const startsAt = typeof body.startsAt === 'string' && !Number.isNaN(Date.parse(body.startsAt)) ? new Date(body.startsAt).toISOString() : null;
  if (!startsAt) problems.push('startsAt must be a date and time.');
  const url = text(body.url, 500, 'url', problems);
  if (url && !/^https?:\/\//i.test(url)) problems.push('url must start with http:// or https://.');
  const event = {
    id: randomId(), title: title ?? '', artists, startsAt: startsAt ?? '', allDay: body.allDay === true,
    venue: text(body.venue, 200, 'venue', problems), city: text(body.city, 200, 'city', problems), url, note: text(body.note, 500, 'note', problems),
    suggestionId: null, savedAt: now.toISOString(),
  };
  return problems.length ? { problems } : event;
}

// All-day shows are stored at 00:00 UTC on their date, so reads reach back far enough to catch
// today's in any time zone, then isUpcoming decides.
const LOOKBACK = 36 * HOUR;

async function upcomingEvents(env: FeedEnv, config: FeedConfig, now: Date): Promise<SavedEvent[]> {
  return (await listEvents(env.DB, new Date(now.getTime() - LOOKBACK).toISOString())).filter(event => isUpcoming(event, now, config.timezone));
}

async function upcomingSuggestions(env: FeedEnv, config: FeedConfig, now: Date): Promise<ConcertItem[]> {
  const after = new Date(now.getTime() - LOOKBACK).toISOString();
  const [concerts, dismissed, saved] = await Promise.all([
    listItems(env.DB, { kinds: ['concert'], order: 'asc', limit: 100, after }) as Promise<ConcertItem[]>,
    dismissedIds(env.DB),
    listEvents(env.DB),
  ]);
  const handled = new Set([...dismissed, ...saved.map(event => event.suggestionId).filter((id): id is string => Boolean(id))]);
  // Group first, so saving or hiding one copy of a show also hides its duplicates.
  return groupConcerts(concerts.filter(item => isUpcoming(item, now, config.timezone)), config.timezone)
    .filter(group => !group.some(item => handled.has(item.id)))
    .map(group => group[0])
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id));
}

function calendarFile(events: SavedEvent[], config: FeedConfig, now: Date, download: boolean): Response {
  const headers: Record<string, string> = { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'no-store' };
  if (download) headers['content-disposition'] = 'attachment; filename="sleeve-notes.ics"';
  return new Response(toIcs(events, config.site.title, now), { headers });
}

function equalTokens(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index++) diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return diff === 0;
}

async function nowPlaying(env: FeedEnv, config: FeedConfig, fetch: Fetcher, now: Date): Promise<NowPlaying | null> {
  if (!config.lastfm.user || !env.LASTFM_API_KEY) return null;
  const cached = await cacheGet<{ value: NowPlaying | null }>(env.DB, 'now-playing', now);
  if (cached) return cached.value;
  let value: NowPlaying | null = null;
  try { value = nowPlayingFrom(await fetchRecentTracks({ config, env, fetch, now }, 1)); } catch { /* show nothing rather than an error */ }
  await cacheSet(env.DB, 'now-playing', { value }, 30_000, now);
  return value;
}

export async function handleApp(request: Request, env: FeedEnv, config: FeedConfig, deps: AppDeps = {}): Promise<Response> {
  const fetch = deps.fetch ?? ((url, init) => globalThis.fetch(url, init));
  const now = deps.now?.() ?? new Date();
  const sources = deps.sources ?? SOURCES;
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();
  const routes: Record<string, Partial<Record<string, () => Promise<Response>>>> = {
    '/api/feed': {
      GET: async () => {
        const asked = (url.searchParams.get('kinds') ?? '').split(',').filter((kind): kind is ItemKind => FEED_KINDS.includes(kind as ItemKind));
        const requested = Number(url.searchParams.get('limit') ?? 30);
        const limit = Number.isFinite(requested) ? Math.min(50, Math.max(1, Math.trunc(requested))) : 30;
        const items = await listItems(env.DB, { kinds: asked.length ? asked : FEED_KINDS, order: 'desc', limit, before: url.searchParams.get('before') ?? undefined });
        const last = items[items.length - 1];
        // The cursor carries the id too, so items sharing a time aren't skipped.
        return json({ items, next: items.length === limit ? `${last.at}|${last.id}` : null }, 200, PUBLIC_CACHE);
      },
    },
    '/api/wishlist': {
      GET: async () => json({ items: await listItems(env.DB, { kinds: ['wish'], order: 'desc', limit: 100 }) }, 200, PUBLIC_CACHE),
    },
    '/api/concerts': {
      GET: async () => json({
        suggestions: await upcomingSuggestions(env, config, now),
        calendar: config.concerts.publicCalendar ? await upcomingEvents(env, config, now) : null,
      }),
    },
    '/api/now-playing': { GET: async () => json({ nowPlaying: await nowPlaying(env, config, fetch, now) }) },
    '/api/status': {
      GET: async () => {
        const ctx: SourceContext = { config, env, fetch, now };
        return json({ version: packageJson.version, sources: await listRuns(env.DB), enabled: sources.filter(source => source.enabled(ctx)).map(source => source.id) }, 200, PUBLIC_CACHE);
      },
    },
    '/api/refresh': { GET: async () => json(await refresh({ db: env.DB, config, env, fetch, now, budgetMs: 45_000, sources })) },
    '/api/calendar.ics': {
      GET: async () => {
        const token = url.searchParams.get('token') ?? '';
        if (!config.concerts.publicCalendar && !equalTokens(token, await calendarToken(env.DB))) return json({ error: 'not_found' }, 404);
        return calendarFile(await listEvents(env.DB, new Date(now.getTime() - 30 * 24 * HOUR).toISOString()), config, now, false);
      },
    },
    '/api/owner/session': { GET: async () => json({ owner: true }) },
    '/api/owner/calendar': {
      GET: async () => json({ events: await upcomingEvents(env, config, now), subscribeUrl: `${url.origin}/api/calendar.ics?token=${await calendarToken(env.DB)}` }),
    },
    '/api/owner/calendar.ics': { GET: async () => calendarFile(await listEvents(env.DB), config, now, true) },
    '/api/owner/calendar-token': {
      POST: async () => {
        await ownerBody(request);
        return json({ subscribeUrl: `${url.origin}/api/calendar.ics?token=${await calendarToken(env.DB, true)}` });
      },
    },
    '/api/owner/dismiss': {
      POST: async () => {
        const body = await ownerBody(request);
        if (typeof body.id !== 'string' || !body.id) throw new HttpError(400, { error: 'invalid', problems: ['id is required.'] });
        await dismiss(env.DB, body.id, now);
        return new Response(null, { status: 204 });
      },
    },
    '/api/owner/events': {
      POST: async () => {
        const body = await ownerBody(request);
        if (typeof body.suggestionId === 'string') {
          const existing = (await listEvents(env.DB)).find(event => event.suggestionId === body.suggestionId);
          if (existing) return json({ event: existing }, 201);
          const item = await getItem(env.DB, body.suggestionId);
          if (!item || item.kind !== 'concert') return json({ error: 'not_found' }, 404);
          const event: SavedEvent = {
            id: randomId(), title: item.title, artists: item.artists, venue: item.venue, city: item.city, startsAt: item.startsAt, allDay: item.allDay,
            url: item.url || null, note: null, suggestionId: item.id, savedAt: now.toISOString(),
          };
          await saveEvent(env.DB, event);
          return json({ event }, 201);
        }
        const event = manualEvent(body, now);
        if ('problems' in event) return json({ error: 'invalid', problems: event.problems }, 400);
        await saveEvent(env.DB, event);
        return json({ event }, 201);
      },
    },
  };

  try {
    if (path.startsWith('/api/owner/events/') && method === 'DELETE') {
      if (!sameOrigin(request)) return json({ error: 'forbidden' }, 403);
      const removed = await deleteEvent(env.DB, decodeURIComponent(path.slice('/api/owner/events/'.length)));
      return removed ? new Response(null, { status: 204 }) : json({ error: 'not_found' }, 404);
    }
    const route = routes[path];
    if (!route) return json({ error: 'not_found' }, 404);
    const handler = route[method] ?? (method === 'HEAD' ? route.GET : undefined);
    if (!handler) return json({ error: 'method_not_allowed' }, 405);
    return await handler();
  } catch (error) {
    if (error instanceof HttpError) return json(error.body, error.status);
    console.error('sleeve notes API error', error);
    return json({ error: 'internal_error' }, 500);
  }
}
