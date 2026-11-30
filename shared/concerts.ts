import type { ConcertItem, SourceId } from './types.ts';
import { dayInZone } from './time.ts';

const PRIORITY: Partial<Record<SourceId, number>> = { calendars: 0, 'post-concerts': 1, ticketmaster: 2 };

/** Lowercase, without accents, punctuation or extra spaces. */
export function normalizeName(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** One suggestion per name and local day; calendars beat posts, which beat Ticketmaster. Sorted by start. */
export function dedupeConcerts(items: ConcertItem[], timeZone: string): ConcertItem[] {
  const best = new Map<string, ConcertItem>();
  for (const item of items) {
    const key = `${dayInZone(item.startsAt, timeZone)}|${normalizeName(item.artists[0] ?? item.title)}`;
    const current = best.get(key);
    if (!current || (PRIORITY[item.source] ?? 9) < (PRIORITY[current.source] ?? 9)) best.set(key, item);
  }
  return [...best.values()].sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id));
}
