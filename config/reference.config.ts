// The reference feed: the original Space. Forks: don't edit this
// file. Copy my-feed.config.example.ts to my-feed.config.ts and edit that.
import { defineFeed } from './schema.ts';

export default defineFeed({
  site: {
    title: 'in rotation',
    wordmark: 'in rotation.',
    tagline: 'Music from the places I follow, the records I want and the shows I might go to.',
  },
  // Provisional until the repository and Space are published.
  upstream: { repository: 'iangmaia/in-rotation', referenceUrl: 'https://in-rotation.view.fast' },
  timezone: 'Europe/Amsterdam',
  bluesky: [],
  mastodon: [],
  instagram: [],
  lastfm: { user: 'iangmaia' },
  discogs: 'iangmaia',
  bandcamp: { fan: 'iangmaia', followed: true, artists: [] },
  concerts: {
    calendars: [],
    ticketmaster: { artists: [], lastfmTopArtists: 30, countryCode: 'NL' },
  },
});
