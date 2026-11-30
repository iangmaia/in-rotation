import type { ConcertItem } from '../../shared/types.ts';
import { zonedToUtc } from '../../shared/time.ts';
import { describeFailure, getText, mapLimit } from './http.ts';
import type { Source } from './types.ts';

export interface IcsEvent { uid: string; summary: string; location: string | null; url: string | null; start: string; allDay: boolean }

const DAY = 86_400_000;

function unescapeText(value: string): string {
  return value.replace(/\\([\;,nN])/g, (_, char: string) => (char === 'n' || char === 'N' ? '\n' : char));
}

/** Splits "NAME;PARAM=a;PARAM2="x:y":value" into its parts, respecting quoted parameter values. */
function splitLine(line: string): { name: string; params: Record<string, string>; value: string } | null {
  let quoted = false;
  for (let index = 0; index < line.length; index++) {
    const char = line[index];
    if (char === '"') quoted = !quoted;
    else if (char === ':' && !quoted) {
      const [name, ...rest] = line.slice(0, index).split(';');
      const params: Record<string, string> = {};
      for (const param of rest) {
        const eq = param.indexOf('=');
        if (eq > 0) params[param.slice(0, eq).toUpperCase()] = param.slice(eq + 1).replace(/^"|"$/g, '');
      }
      return { name: name.toUpperCase(), params, value: line.slice(index + 1) };
    }
  }
  return null;
}

function parseStart(value: string, params: Record<string, string>, fallbackZone: string): { start: string; allDay: boolean } | null {
  const date = /^(\d{4})(\d{2})(\d{2})$/.exec(value);
  if (date || params.VALUE === 'DATE') {
    if (!date) return null;
    return { start: new Date(Date.UTC(+date[1], +date[2] - 1, +date[3])).toISOString(), allDay: true };
  }
  const time = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(value);
  if (!time) return null;
  const local = { year: +time[1], month: +time[2], day: +time[3], hour: +time[4], minute: +time[5], second: +time[6] };
  if (time[7]) return { start: new Date(asUtcMs(local)).toISOString(), allDay: false };
  for (const zone of [params.TZID, fallbackZone]) {
    if (!zone) continue;
    try { return { start: zonedToUtc(local, zone).toISOString(), allDay: false }; } catch { /* not an IANA zone; try the fallback */ }
  }
  return { start: new Date(asUtcMs(local)).toISOString(), allDay: false };
}

function asUtcMs(local: { year: number; month: number; day: number; hour: number; minute: number; second: number }): number {
  return Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second);
}

/** VEVENTs of an iCalendar file. Other components are ignored, and so is RRULE: each event counts once. */
export function parseIcs(text: string, fallbackZone: string): IcsEvent[] {
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const events: IcsEvent[] = [];
  let depth = 0;
  let current: Partial<IcsEvent> | null = null;
  for (const line of lines) {
    const parsed = splitLine(line);
    if (!parsed) continue;
    const { name, params, value } = parsed;
    if (name === 'BEGIN') {
      depth++;
      if (value.toUpperCase() === 'VEVENT' && depth === 2) current = {};
      continue;
    }
    if (name === 'END') {
      if (value.toUpperCase() === 'VEVENT' && current) {
        if (current.uid && current.start) events.push({ uid: current.uid, summary: current.summary ?? '', location: current.location ?? null, url: current.url ?? null, start: current.start, allDay: current.allDay ?? false });
        current = null;
      }
      depth--;
      continue;
    }
    if (!current) continue;
    if (name === 'UID') current.uid = value;
    else if (name === 'SUMMARY') current.summary = unescapeText(value);
    else if (name === 'LOCATION') current.location = unescapeText(value) || null;
    else if (name === 'URL') current.url = value || null;
    else if (name === 'DTSTART') Object.assign(current, parseStart(value, params, fallbackZone) ?? {});
  }
  return events;
}

/** Events from calendar links in the coming year become concert suggestions. */
export const calendarsSource: Source = {
  id: 'calendars',
  intervalMinutes: 360,
  enabled: ctx => ctx.config.concerts.calendars.length > 0,
  async run(ctx) {
    const calendars = ctx.config.concerts.calendars;
    const from = new Date(ctx.now.getTime() - DAY).toISOString();
    const until = new Date(ctx.now.getTime() + 365 * DAY).toISOString();
    const results = await mapLimit(calendars, 3, calendar => getText(ctx.fetch, calendar.url.replace(/^webcal:/i, 'https:')));
    const items: ConcertItem[] = [];
    const errors: string[] = [];
    results.forEach((result, index) => {
      const calendar = calendars[index];
      if (result.status === 'rejected') { errors.push(describeFailure(calendar.name, result.reason)); return; }
      for (const event of parseIcs(result.value, ctx.config.timezone)) {
        if (event.start < from || event.start > until) continue;
        items.push({
          id: `calendars:${calendar.name}:${event.uid}:${event.start}`, source: 'calendars', kind: 'concert', at: event.start, startsAt: event.start, allDay: event.allDay,
          url: event.url ?? '', title: event.summary || 'Untitled event', artists: [], venue: event.location, city: null, origin: calendar.name,
        });
      }
    });
    return { items, errors };
  },
};
