# in rotation.

A music feed for one person. It shows what's happening in music for you, and nothing else:

- **Feed:** posts from the music accounts you follow on Bluesky, Mastodon and Instagram, new releases from Bandcamp artists and labels you follow, albums you've listened to on Last.fm (grouped by album, with what's playing now), and records you've added to your wishlist or bought.
- **Wishlist:** your Bandcamp wishlist and Discogs wantlist in one place.
- **Concerts:** shows suggested from calendar links and Ticketmaster, including dates for your Last.fm top artists. Save the ones you want into your own calendar on the site, add shows by hand, and subscribe to it from any calendar app.

It runs as a [Spacefast](https://spacefast.com) Space. Anyone can make their own copy: there's a **Make your own music feed on Spacefast** link at the bottom of every page.

## Make your own

1. **Fork it** on GitHub.
2. **Give it a Space.** On Spacefast, create a Space, open **Builds → Connect GitHub**, and pick your fork. Every push to `main` publishes it.
3. **Make it yours.** Copy `my-feed.config.example.ts` to `my-feed.config.ts` and fill in your accounts. To change colours or type, add `my-theme.css` (see [Theme](#theme)).
4. **Keep it yours.** Leave the Space's General access on **Private**. The app's `sf.jsonc` makes the feed public and keeps `/owner` private to your Space's team, so only you can save shows. Switching the whole Space to Public would let anyone edit your calendar. Sign in at `/owner` with your Spacefast account.
5. **Add your keys** as Space variables (`sf env set NAME --value-from-stdin`, or the dashboard). See [Keys](#keys).
6. **Stay up to date.** Press **Sync fork** on GitHub when the original changes.

### Which files are yours

| Yours | The original's |
| --- | --- |
| `my-feed.config.ts`, `my-theme.css` | everything else |

The original repository never contains `my-feed.config.ts` or `my-theme.css`, so syncing your fork never conflicts on them. You can edit any other file too; those edits may need merging when you sync.

If a copy has no `my-feed.config.ts`, it shows the reference feed and says so in a banner.

## Configuration

`my-feed.config.ts` exports `defineFeed({...})`. Every key is optional; `my-feed.config.example.ts` explains each one. The main ones:

| Key | What it does |
| --- | --- |
| `timezone` | Your IANA time zone, for concert dates, e.g. `'Europe/Amsterdam'`. |
| `bluesky` | Bluesky handles whose posts you want. |
| `mastodon` | Mastodon accounts, e.g. `'@band@mastodon.social'`. |
| `instagram` | Instagram business or creator usernames. Needs the Instagram keys. |
| `lastfm.user`, `lastfm.minTracks` | Your Last.fm user. Albums with at least `minTracks` plays in a row (default 3) show in the feed. |
| `discogs` | Your Discogs username; its public wantlist joins the wishlist. |
| `bandcamp.fan`, `bandcamp.followed`, `bandcamp.artists` | Your Bandcamp username (wishlist and purchases), whether to watch the artists and labels you follow for new releases, and extra ones to watch. |
| `concerts.calendars` | Calendar links (`.ics`, `webcal:`) whose events become suggestions, e.g. a venue's. |
| `concerts.ticketmaster` | Artists to look up, how many Last.fm top artists to add (default 30), and an optional country code. |
| `concerts.publicCalendar` | Show your saved shows to visitors. Off by default. |
| `mute` | Posts containing these words or phrases are left out. |
| `site`, `makeYourOwn`, `upstream` | Titles and the links back to the original. |

### Theme

`my-theme.css` loads after the app's own styles. Override the tokens in `src/styles/base.css`:

```css
:root { --paper: #f2ede3; --ink: #1b2a49; --soft: #5b6478; }
:root[data-theme=dark] { --paper: #0f1420; --ink: #e8e2d4; }
```

## Keys

All optional. Each one turns a source on.

| Variable | Turns on |
| --- | --- |
| `LASTFM_API_KEY` | Listening, now playing, and top artists for concert lookups. [Get one](https://www.last.fm/api/account/create). |
| `TICKETMASTER_API_KEY` | Concert suggestions from Ticketmaster. [Get one](https://developer.ticketmaster.com/). |
| `INSTAGRAM_ACCESS_TOKEN`, `INSTAGRAM_USER_ID` | The Instagram accounts in your config, through your own Meta app and an Instagram business or creator account ([Business Discovery](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/business-discovery)). `INSTAGRAM_GRAPH_VERSION` overrides the API version (default `v24.0`). |
| `DISCOGS_TOKEN` | Only for a private Discogs wantlist. |
| `ANTHROPIC_API_KEY` | Finds concert dates in the posts you follow, with Claude. `ANTHROPIC_MODEL` picks the model (default `claude-opus-5-5`); only posts that name a day and a show word are sent, each once. |

## How the sources work, and their limits

- **Bluesky and Mastodon** use their public APIs. No keys.
- **Instagram** has no API for "accounts I follow". Business Discovery reads public posts of business and creator accounts you list, through a token from your own Meta app.
- **Bandcamp** has no API for fans. The app reads your public fan page and the list endpoints the site uses, and the public pages of artists you follow. Bandcamp can change these without notice. Releases are checked 30 artists at a time, so a long follow list is covered about twice a day.
- **Discogs** reads the newest 300 records of your wantlist.
- **Last.fm** groups plays from one album, at most 45 minutes apart, into one feed entry.
- **Concerts:** Bandsintown's API is only for artists, and Songkick isn't issuing keys, so suggestions come from calendar links and Ticketmaster (and from posts, with an Anthropic key). Suggestions for the same artist on the same day are merged; your own calendars win.
- X (Twitter) isn't supported: reading it is paid per post.

Sources refresh on a schedule: a Spacefast cron calls `/api/refresh` twice an hour, and each source runs when its own interval has passed (30 minutes for posts and listening, up to 12 hours for Ticketmaster). A source that fails tries again at the next run.

## How it's built

- `src/`: the React front end, after Blue Note back covers: Libre Bodoni, Jost and Special Elite, ink on paper, light and dark.
- `server/`: one Spacefast Functions worker at `/api/*`. `server/sources/` has one adapter per source; `server/refresh.ts` runs them; `server/items.ts` stores everything in the Space's database (MySQL on Spacefast, SQLite locally).
- `config/schema.ts`: the config shape and defaults. `config/reference.config.ts` is the original's own feed.
- `scripts/build.ts`: turns the Vite build into `deploy/`: static files, `functions/api/[...path].js`, and `sf.jsonc` with the cron and access rules.

## Local development

Needs Node 24 or later.

```bash
npm install
cp .env.example .env.local   # optional: add keys
npm run dev                  # http://127.0.0.1:5173, data in .data/
curl http://127.0.0.1:5173/api/refresh
```

Locally, owner routes are open. `IN_ROTATION_VISITOR=1 npm run dev` shows the site as a visitor sees it. `IN_ROTATION_FIXTURES=1 npm run dev` serves made-up data and makes no outside requests.

```bash
npm test               # unit tests
npm run test:browser   # Playwright, against fixture data
npm run build          # typecheck, then build deploy/
```

To publish by hand instead of through GitHub: `npx spacefast publish deploy`.

## License

MIT. Not affiliated with any of the services it reads from.
