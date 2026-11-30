/** Everything the feed stores and serves, normalized across sources. */
export type SourceId =
  | 'bluesky' | 'mastodon' | 'instagram' | 'lastfm' | 'discogs'
  | 'bandcamp-fan' | 'bandcamp-releases' | 'calendars' | 'ticketmaster' | 'post-concerts';

export interface Media { url: string; alt: string }
export interface LinkCard { url: string; title: string; image: string | null }

interface ItemBase {
  /** Stable across refreshes, prefixed with the source, e.g. "bluesky:at://…". */
  id: string;
  source: SourceId;
  /** ISO-8601 UTC. The sort key: when it happened, or when a concert starts. */
  at: string;
  /** The original on its own site. */
  url: string;
}

export interface PostItem extends ItemBase {
  kind: 'post';
  author: { name: string; handle: string; avatar: string | null };
  text: string;
  media: Media[];
  link: LinkCard | null;
}

export interface ReleaseItem extends ItemBase {
  kind: 'release';
  artist: string;
  title: string;
  image: string | null;
  /** ISO date the release comes out, which may be in the future. */
  releaseDate: string | null;
}

export interface ListenItem extends ItemBase {
  kind: 'listen';
  artist: string;
  album: string;
  image: string | null;
  tracks: number;
  startedAt: string;
}

export interface WishItem extends ItemBase {
  kind: 'wish' | 'collected';
  artist: string;
  title: string;
  image: string | null;
}

export interface ConcertItem extends ItemBase {
  kind: 'concert';
  title: string;
  artists: string[];
  venue: string | null;
  city: string | null;
  /** Same as `at`. All-day events start at 00:00 UTC on their date. */
  startsAt: string;
  allDay: boolean;
  /** Where the suggestion came from, e.g. a calendar's name or "Ticketmaster". */
  origin: string;
}

export type FeedItem = PostItem | ReleaseItem | ListenItem | WishItem | ConcertItem;
export type ItemKind = FeedItem['kind'];

export interface NowPlaying { artist: string; track: string; album: string; image: string | null; url: string }

export interface SourceStatus {
  source: SourceId;
  lastRunAt: string | null;
  lastOkAt: string | null;
  error: string | null;
  saved: number;
}

/** A show the owner saved to their calendar, from a suggestion or by hand. */
export interface SavedEvent {
  id: string;
  title: string;
  artists: string[];
  venue: string | null;
  city: string | null;
  startsAt: string;
  allDay: boolean;
  url: string | null;
  note: string | null;
  suggestionId: string | null;
  savedAt: string;
}
