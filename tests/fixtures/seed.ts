// Fixture data for local development (SLEEVE_NOTES_FIXTURES=1) and browser tests.
import { recordRun, saveItems } from '../../server/items.ts';
import type { Database } from '../../server/db.ts';
import type { Fetcher } from '../../server/sources/http.ts';
import type { ConcertItem, FeedItem } from '../../shared/types.ts';

const DAY = 86_400_000;

/** A flat colour square, so covers render without the network. */
export function swatch(color: string): string {
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="${color}"/></svg>`)}`;
}

export async function seed(db: Database, now: Date): Promise<void> {
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const ahead = (days: number, hourUtc = 19) => { const d = new Date(now.getTime() + days * DAY); d.setUTCHours(hourUtc, 0, 0, 0); return d.toISOString(); };
  const day = (days: number) => `${new Date(now.getTime() + days * DAY).toISOString().slice(0, 10)}T00:00:00.000Z`;
  const concert = (id: string, startsAt: string, title: string, extra: Partial<ConcertItem> = {}): ConcertItem => ({
    id, source: 'ticketmaster', kind: 'concert', at: startsAt, startsAt, allDay: false, url: 'https://tickets.example/' + id, title, artists: [title],
    venue: 'Paradiso', city: 'Amsterdam, NL', origin: 'Ticketmaster', ...extra,
  });
  const items: FeedItem[] = [
    { id: 'bluesky:fixture-1', source: 'bluesky', kind: 'post', at: ago(25 * 60_000), url: 'https://bsky.app/profile/okay.bsky.social/post/1',
      author: { name: 'Okay Records', handle: 'okay.bsky.social', avatar: swatch('#1d3557') },
      text: 'Test pressings came back today. Sounds right.\nOut in March.', media: [{ url: swatch('#e63946'), alt: 'Front cover' }, { url: swatch('#457b9d'), alt: 'Back cover' }], link: null },
    { id: 'mastodon:fixture-2', source: 'mastodon', kind: 'post', at: ago(3 * 3600_000), url: 'https://mastodon.social/@band/2',
      author: { name: 'The Band', handle: '@band@mastodon.social', avatar: null },
      text: 'Tour dates are up & tickets go on sale Friday.', media: [], link: { url: 'https://band.example/tour', title: 'Tour 2027', image: swatch('#2a9d8f') } },
    { id: 'bandcamp:release:fixture-future', source: 'bandcamp-releases', kind: 'release', at: ago(5 * 3600_000), url: 'https://lonely.bandcamp.com/album/home',
      artist: 'Lonely Lady', title: 'Home Recordings', image: swatch('#f4a261'), releaseDate: day(60) },
    { id: 'lastfm:fixture-session', source: 'lastfm', kind: 'listen', at: ago(26 * 3600_000), url: 'https://www.last.fm/music/Nala+Sinephro/Endlessness',
      artist: 'Nala Sinephro', album: 'Endlessness', image: swatch('#264653'), tracks: 5, startedAt: ago(27 * 3600_000) },
    { id: 'bandcamp:release:fixture-past', source: 'bandcamp-releases', kind: 'release', at: ago(2 * DAY), url: 'https://okay.bandcamp.com/album/sampler',
      artist: 'Okay Records', title: 'Label Sampler', image: swatch('#e9c46a'), releaseDate: ago(2 * DAY) },
    { id: 'bandcamp:wish:fixture-1', source: 'bandcamp-fan', kind: 'wish', at: ago(3 * DAY), url: 'https://sax.bandcamp.com/album/alive', artist: 'Saxophone Player', title: 'Alive Today', image: swatch('#6d597a') },
    { id: 'discogs:want:fixture-2', source: 'discogs', kind: 'wish', at: ago(4 * DAY), url: 'https://www.discogs.com/release/1001', artist: 'Baden Powell, Vinicius De Moraes', title: 'Os Afro-Sambas', image: swatch('#b56576') },
    { id: 'bandcamp:collected:fixture-3', source: 'bandcamp-fan', kind: 'collected', at: ago(5 * DAY), url: 'https://night.bandcamp.com/album/nighthawks', artist: 'Night Band', title: 'Nighthawks', image: swatch('#355070') },
    concert('ticketmaster:fixture-1', ahead(5), 'Nala Sinephro'),
    concert('ticketmaster:fixture-2', day(40), 'Hermeto Pascoal', { allDay: true, venue: 'TivoliVredenburg', city: 'Utrecht, NL' }),
    { ...concert('calendars:fixture-3', ahead(12, 20), 'Record Fair'), source: 'calendars', artists: [], origin: 'Venue calendar', venue: 'De Hallen', city: null },
  ];
  await saveItems(db, items, now);
  for (const source of ['bluesky', 'mastodon', 'lastfm', 'bandcamp-fan', 'bandcamp-releases', 'discogs', 'ticketmaster', 'calendars'] as const) {
    await recordRun(db, { source, lastRunAt: ago(20 * 60_000), lastOkAt: ago(20 * 60_000), error: null, saved: 1 });
  }
}

/** Answers Last.fm's now-playing request and refuses everything else, so fixture mode never touches the network. */
export const fixtureFetch: Fetcher = async url => {
  if (url.includes('ws.audioscrobbler.com') && url.includes('getrecenttracks')) {
    return new Response(JSON.stringify({ recenttracks: { track: [{ artist: { '#text': 'Alice Coltrane' }, album: { '#text': 'Journey in Satchidananda' }, name: 'Blue Nile', url: 'https://www.last.fm/music/Alice+Coltrane/_/Blue+Nile', image: [], '@attr': { nowplaying: 'true' } }] } }), { headers: { 'content-type': 'application/json' } });
  }
  throw new Error('offline: fixture mode makes no requests');
};
