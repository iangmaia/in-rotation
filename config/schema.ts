/**
 * The shape of a feed's configuration. Upstream owns this file; forks configure
 * their feed in `my-feed.config.ts` instead (see config/example.config.ts).
 * Nothing here is secret: API keys live in environment variables.
 */
export interface FeedConfig {
  site: { title: string; wordmark: string; tagline: string; description: string };
  /** Where the original lives, for the "Make your own" page and the footer. */
  upstream: { repository: string; referenceUrl: string };
  /** Show the "Make your own music feed on Spacefast" link. */
  makeYourOwn: boolean;
  /** IANA time zone used for concert dates, e.g. "Europe/Amsterdam". */
  timezone: string;
  /** Bluesky handles, e.g. "label.bsky.social". */
  bluesky: string[];
  /** Mastodon accounts, e.g. "@band@mastodon.social". */
  mastodon: string[];
  /** Instagram usernames of business or creator accounts. Needs INSTAGRAM_ACCESS_TOKEN. */
  instagram: string[];
  /** Last.fm user; listening sessions of at least `minTracks` tracks from one album show in the feed. */
  lastfm: { user: string | null; minTracks: number };
  /** Discogs username whose public wantlist joins the wishlist. */
  discogs: string | null;
  /** Bandcamp fan username, whether to watch the artists they follow, and extra artists or labels to watch. */
  bandcamp: { fan: string | null; followed: boolean; artists: string[] };
  concerts: {
    /** Calendar links (.ics) whose events become suggestions. */
    calendars: { name: string; url: string }[];
    /** Artists to look up on Ticketmaster, plus this many Last.fm top artists. Needs TICKETMASTER_API_KEY. */
    ticketmaster: { artists: string[]; lastfmTopArtists: number; countryCode: string | null };
    /** Show your saved calendar to visitors. Off by default. */
    publicCalendar: boolean;
  };
  /** Posts containing any of these words or phrases are left out. */
  mute: string[];
}

type DeepPartial<T> = T extends readonly (infer U)[] ? U[] : T extends object ? { [K in keyof T]?: DeepPartial<T[K]> } : T;
export type FeedConfigInput = DeepPartial<FeedConfig>;

export const DEFAULT_CONFIG: FeedConfig = {
  site: {
    title: 'sleeve notes',
    wordmark: 'sleeve notes.',
    tagline: 'Music from the places I follow, the records I want and the shows I might go to.',
    description: 'A music feed: posts, new releases, listening, a wishlist and concerts.',
  },
  upstream: { repository: '', referenceUrl: '' },
  makeYourOwn: true,
  timezone: 'UTC',
  bluesky: [],
  mastodon: [],
  instagram: [],
  lastfm: { user: null, minTracks: 3 },
  discogs: null,
  bandcamp: { fan: null, followed: true, artists: [] },
  concerts: {
    calendars: [],
    ticketmaster: { artists: [], lastfmTopArtists: 30, countryCode: null },
    publicCalendar: false,
  },
  mute: [],
};

export class ConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(`The feed config has ${problems.length === 1 ? 'a problem' : `${problems.length} problems`}:\n- ${problems.join('\n- ')}`);
    this.name = 'ConfigError';
  }
}

/** Identity helper that gives config files type checking and completion. */
export function defineFeed(input: FeedConfigInput): FeedConfigInput {
  return input;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Objects merge key by key; arrays and scalars from the input replace the default. */
function merge<T>(base: T, input: unknown): T {
  if (!isPlainObject(base) || !isPlainObject(input)) return (input === undefined ? base : input) as T;
  const result: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue;
    result[key] = key in base ? merge((base as Record<string, unknown>)[key], value) : value;
  }
  return result as T;
}

function validTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

function validUrl(value: string, protocols: string[]): boolean {
  try { return protocols.includes(new URL(value).protocol); } catch { return false; }
}

function checkStrings(problems: string[], path: string, value: unknown) {
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string' || !item.trim())) problems.push(`${path} must be a list of non-empty strings.`);
}

/** Fills defaults and reports every problem at once. */
export function resolveConfig(input: FeedConfigInput): FeedConfig {
  const config = merge(DEFAULT_CONFIG, input);
  const problems: string[] = [];
  if (typeof config.timezone !== 'string' || !validTimeZone(config.timezone)) problems.push(`timezone "${String(config.timezone)}" is not a known IANA time zone.`);
  for (const key of ['bluesky', 'mastodon', 'instagram', 'mute'] as const) checkStrings(problems, key, config[key]);
  if (!Number.isInteger(config.lastfm.minTracks) || config.lastfm.minTracks < 1) problems.push('lastfm.minTracks must be a whole number of at least 1.');
  checkStrings(problems, 'bandcamp.artists', config.bandcamp.artists);
  if (!Array.isArray(config.concerts.calendars)) problems.push('concerts.calendars must be a list.');
  else config.concerts.calendars.forEach((calendar, index) => {
    if (!calendar || typeof calendar.name !== 'string' || !calendar.name.trim()) problems.push(`concerts.calendars[${index}].name must be a non-empty string.`);
    if (!calendar || typeof calendar.url !== 'string' || !validUrl(calendar.url, ['https:', 'http:', 'webcal:'])) problems.push(`concerts.calendars[${index}].url must be an https, http or webcal link.`);
  });
  checkStrings(problems, 'concerts.ticketmaster.artists', config.concerts.ticketmaster.artists);
  const top = config.concerts.ticketmaster.lastfmTopArtists;
  if (!Number.isInteger(top) || top < 0 || top > 100) problems.push('concerts.ticketmaster.lastfmTopArtists must be a whole number from 0 to 100.');
  const country = config.concerts.ticketmaster.countryCode;
  if (country !== null && !/^[A-Z]{2}$/.test(country)) problems.push('concerts.ticketmaster.countryCode must be a two-letter country code such as "NL", or null.');
  if (config.upstream.referenceUrl && !validUrl(config.upstream.referenceUrl, ['https:', 'http:'])) problems.push('upstream.referenceUrl must be an https link, or empty.');
  if (config.upstream.repository && !/^[\w.-]+\/[\w.-]+$/.test(config.upstream.repository)) problems.push('upstream.repository must look like "owner/repo", or be empty.');
  if (problems.length) throw new ConfigError(problems);
  return config;
}
