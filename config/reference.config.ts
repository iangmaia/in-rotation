// The reference feed: the original sleeve notes Space. Forks: don't edit this
// file. Copy config/example.config.ts to my-feed.config.ts and edit that.
import { defineFeed } from './schema.ts';

export default defineFeed({
  site: {
    title: 'sleeve notes',
    wordmark: 'sleeve notes.',
    tagline: 'Music from the places I follow, the records I want and the shows I might go to.',
  },
  // Provisional until the repository and Space are published.
  upstream: { repository: 'iangmaia/sleeve-notes', referenceUrl: 'https://sleeve-notes.view.fast' },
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
