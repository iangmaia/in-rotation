import type { SourceId } from '../shared/types.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function dayMonth(iso: string, now: Date, timeZone?: string): string {
  const date = new Date(iso);
  const sameYear = new Intl.DateTimeFormat('en-GB', { year: 'numeric', timeZone }).format(date) === new Intl.DateTimeFormat('en-GB', { year: 'numeric', timeZone }).format(now);
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }), timeZone }).format(date);
}

/** "just now", "5 min", "3 h", "2 d", then "14 Nov" (or "14 Nov 2025" in another year). */
export function timeAgo(iso: string, now: Date, timeZone?: string): string {
  const elapsed = now.getTime() - Date.parse(iso);
  if (elapsed < MINUTE) return 'just now';
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)} min`;
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} h`;
  if (elapsed < 7 * DAY) return `${Math.floor(elapsed / DAY)} d`;
  return dayMonth(iso, now, timeZone);
}

/** "4 Dec", or "29 Jan 2027" in another year. Release dates are calendar days, so callers pass "UTC". */
export function shortDate(iso: string, now: Date, timeZone?: string): string {
  return dayMonth(iso, now, timeZone);
}

const LABELS: Record<SourceId, string> = {
  bluesky: 'Bluesky', mastodon: 'Mastodon', instagram: 'Instagram', lastfm: 'Last.fm', discogs: 'Discogs',
  'bandcamp-fan': 'Bandcamp', 'bandcamp-releases': 'Bandcamp', calendars: 'Calendar', ticketmaster: 'Ticketmaster', 'post-concerts': 'From a post',
};

export function sourceLabel(source: SourceId): string {
  return LABELS[source] ?? source;
}

/** "A", "A and B", "A, B and C". */
export function listJoin(items: string[]): string {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** The calendar day, weekday and start time of a show in `timeZone`. All-day events are calendar dates, read in UTC. */
export function concertDate(item: { startsAt: string; allDay: boolean }, timeZone: string): { day: string; weekday: string; time: string | null } {
  const zone = item.allDay ? 'UTC' : timeZone;
  const date = new Date(item.startsAt);
  return {
    day: new Intl.DateTimeFormat('en-GB', { day: 'numeric', timeZone: zone }).format(date),
    weekday: new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: zone }).format(date),
    time: item.allDay ? null : new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zone }).format(date),
  };
}

/** "December 2026". */
export function monthHeading(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone }).format(new Date(iso));
}
