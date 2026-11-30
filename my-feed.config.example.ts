// Copy this file to my-feed.config.ts (next to it) in your fork and fill it in.
// The upstream repository never contains my-feed.config.ts, so syncing your
// fork never conflicts with it. Leave out anything you don't use.
// API keys never go here: set them as Space variables (see the README).
import { defineFeed } from './config/schema.ts';

export default defineFeed({
  site: {
    // The browser tab title.
    title: 'sleeve notes',
    // The logo text in the header.
    wordmark: 'sleeve notes.',
    // One line under the header on the feed page.
    tagline: 'Music from the places I follow, the records I want and the shows I might go to.',
    // The description search engines and link previews show.
    description: 'A music feed: posts, new releases, listening, a wishlist and concerts.',
  },
  // Where the original lives. Keep these pointing at upstream so your
  // "Make your own" page sends people to the original.
  upstream: { repository: '', referenceUrl: '' },
  // Show the "Make your own music feed on Spacefast" link in the footer.
  makeYourOwn: true,
  // Your time zone, for concert dates. A name from the IANA list.
  timezone: 'UTC',
  // Bluesky handles whose posts you want, e.g. 'label.bsky.social'.
  bluesky: [],
  // Mastodon accounts, e.g. '@band@mastodon.social'.
  mastodon: [],
  // Instagram business or creator accounts, e.g. 'bluenoterecords'.
  // Needs INSTAGRAM_ACCESS_TOKEN and INSTAGRAM_USER_ID.
  instagram: [],
  // Your Last.fm user. Albums you play at least minTracks tracks of show in
  // the feed. Needs LASTFM_API_KEY.
  lastfm: { user: null, minTracks: 3 },
  // Your Discogs username. Its public wantlist joins your wishlist.
  discogs: null,
  bandcamp: {
    // Your Bandcamp username. Your public wishlist and purchases show up.
    fan: null,
    // Watch the artists and labels you follow on Bandcamp for new releases.
    followed: true,
    // More artists or labels to watch, e.g. 'warprecords' or a full URL.
    artists: [],
  },
  concerts: {
    // Calendar links (.ics) whose events become suggestions, e.g. a venue's.
    calendars: [],
    ticketmaster: {
      // Artists to look up on Ticketmaster. Needs TICKETMASTER_API_KEY.
      artists: [],
      // Also look up this many of your Last.fm top artists.
      lastfmTopArtists: 30,
      // Limit results to one country, e.g. 'NL', or null for everywhere.
      countryCode: null,
    },
    // Show the shows you've saved to visitors. Off keeps them to yourself.
    publicCalendar: false,
  },
  // Posts containing any of these words or phrases are left out.
  mute: [],
});
