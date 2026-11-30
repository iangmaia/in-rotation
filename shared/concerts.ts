import type { ConcertItem, SourceId } from './types.ts';
import { dayInZone } from './time.ts';

const PRIORITY: Partial<Record<SourceId, number>> = { calendars: 0, 'post-concerts': 1, ticketmaster: 2 };
const SIX_HOURS = 6 * 3600_000;

/** Lowercase, without accents, punctuation or extra spaces. */
export function normalizeName(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** The calendar day of a show: all-day events are dates (stored at 00:00 UTC); timed ones are read in `timeZone`. */
export function showDay(item: { startsAt: string; allDay: boolean }, timeZone: string): string {
  return item.allDay ? item.startsAt.slice(0, 10) : dayInZone(item.startsAt, timeZone);
}

/** Still worth listing: an all-day show through the end of its day, a timed one until six hours after it starts. */
export function isUpcoming(item: { startsAt: string; allDay: boolean }, now: Date, timeZone: string): boolean {
  return item.allDay ? item.startsAt.slice(0, 10) >= dayInZone(now.toISOString(), timeZone) : Date.parse(item.startsAt) >= now.getTime() - SIX_HOURS;
}

/** Suggestions for the same name on the same local day, each group best first (calendars, then posts, then Ticketmaster). */
export function groupConcerts(items: ConcertItem[], timeZone: string): ConcertItem[][] {
  const groups = new Map<string, ConcertItem[]>();
  for (const item of items) {
    const key = `${showDay(item, timeZone)}|${normalizeName(item.artists[0] ?? item.title)}`;
    groups.set(key, [...groups.get(key) ?? [], item]);
  }
  return [...groups.values()].map(group => [...group].sort((a, b) => (PRIORITY[a.source] ?? 9) - (PRIORITY[b.source] ?? 9)));
}

/** One suggestion per name and local day, sorted by start. */
export function dedupeConcerts(items: ConcertItem[], timeZone: string): ConcertItem[] {
  return groupConcerts(items, timeZone).map(group => group[0]).sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id));
}
