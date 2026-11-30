import type { ConcertItem } from '../../shared/types.ts';
import { normalizeName } from '../../shared/concerts.ts';
import { describeFailure, getJson, mapLimit } from './http.ts';
import { arr, iso, obj, opt, str } from './json.ts';
import type { Source, SourceContext } from './types.ts';

const MAX_ARTISTS = 60;
const MIN_GAP_MS = 220; // Ticketmaster allows 5 requests a second.

async function topArtists(ctx: SourceContext): Promise<string[]> {
  const count = ctx.config.concerts.ticketmaster.lastfmTopArtists;
  if (!count || !ctx.config.lastfm.user || !ctx.env.LASTFM_API_KEY) return [];
  const data = await getJson<unknown>(ctx.fetch, `https://ws.audioscrobbler.com/2.0/?method=user.gettopartists&user=${encodeURIComponent(ctx.config.lastfm.user)}&api_key=${encodeURIComponent(ctx.env.LASTFM_API_KEY)}&format=json&period=6month&limit=${count}`);
  return arr(obj(obj(data).topartists).artist).map(artist => str(obj(artist).name)).filter(Boolean);
}

function mapEvent(raw: unknown): ConcertItem | null {
  const event = obj(raw);
  const start = obj(obj(event.dates).start);
  const venue = obj(arr(obj(event._embedded).venues)[0]);
  const dateTime = start.timeTBA ? null : iso(start.dateTime);
  const localDate = /^\d{4}-\d{2}-\d{2}$/.test(str(start.localDate)) ? str(start.localDate) : null;
  const startsAt = dateTime ?? (localDate ? `${localDate}T00:00:00.000Z` : null);
  if (!str(event.id) || !startsAt) return null;
  const city = [str(obj(venue.city).name), str(obj(venue.country).countryCode)].filter(Boolean).join(', ');
  return {
    id: `ticketmaster:${str(event.id)}`, source: 'ticketmaster', kind: 'concert', at: startsAt, startsAt, allDay: !dateTime,
    url: str(event.url), title: str(event.name), artists: arr(obj(event._embedded).attractions).map(attraction => str(obj(attraction).name)).filter(Boolean),
    venue: opt(venue.name), city: city || null, origin: 'Ticketmaster',
  };
}

export const ticketmasterSource: Source = {
  id: 'ticketmaster',
  intervalMinutes: 720,
  enabled: ctx => Boolean(ctx.env.TICKETMASTER_API_KEY) && (ctx.config.concerts.ticketmaster.artists.length > 0
    || Boolean(ctx.config.concerts.ticketmaster.lastfmTopArtists && ctx.config.lastfm.user && ctx.env.LASTFM_API_KEY)),
  async run(ctx) {
    const errors: string[] = [];
    let fromLastfm: string[] = [];
    try { fromLastfm = await topArtists(ctx); } catch (error) { errors.push(describeFailure('Last.fm top artists', error)); }
    const seen = new Set<string>();
    const artists = [...ctx.config.concerts.ticketmaster.artists, ...fromLastfm].filter(artist => {
      const key = normalizeName(artist);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, MAX_ARTISTS);
    const country = ctx.config.concerts.ticketmaster.countryCode;
    let nextSlot = 0;
    const results = await mapLimit(artists, 2, async artist => {
      const wait = Math.max(0, nextSlot - Date.now());
      nextSlot = Math.max(Date.now(), nextSlot) + MIN_GAP_MS;
      if (wait) await new Promise(resolve => setTimeout(resolve, wait));
      const data = await getJson<unknown>(ctx.fetch, `https://app.ticketmaster.com/discovery/v2/events.json?apikey=${encodeURIComponent(ctx.env.TICKETMASTER_API_KEY!)}&keyword=${encodeURIComponent(artist)}&classificationName=music&sort=date,asc&size=50${country ? `&countryCode=${country}` : ''}`);
      const wanted = normalizeName(artist);
      return arr(obj(obj(data)._embedded).events).map(mapEvent)
        .filter((event): event is ConcertItem => event !== null && event.artists.some(name => normalizeName(name) === wanted));
    });
    const items: ConcertItem[] = [];
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') items.push(...result.value);
      else errors.push(describeFailure(artists[index], result.reason));
    });
    return { items, errors };
  },
};
