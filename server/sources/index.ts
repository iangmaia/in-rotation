import { bandcampFanSource, bandcampReleasesSource } from './bandcamp.ts';
import { blueskySource } from './bluesky.ts';
import { discogsSource } from './discogs.ts';
import { calendarsSource } from './ics.ts';
import { instagramSource } from './instagram.ts';
import { lastfmSource } from './lastfm.ts';
import { mastodonSource } from './mastodon.ts';
import { postConcertsSource } from './post-concerts.ts';
import { ticketmasterSource } from './ticketmaster.ts';
import type { Source } from './types.ts';

export const SOURCES: Source[] = [
  blueskySource, mastodonSource, instagramSource, lastfmSource, discogsSource,
  bandcampFanSource, bandcampReleasesSource, calendarsSource, ticketmasterSource, postConcertsSource,
];
