import type { SavedEvent } from '../shared/types.ts';

function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Folds a content line at 75 octets without splitting a UTF-8 character. */
function fold(line: string): string {
  const encoder = new TextEncoder();
  const out: string[] = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    const limit = out.length ? 74 : 75; // continuation lines start with a space
    if (size + bytes > limit) { out.push(current); current = ''; size = 0; }
    current += char;
    size += bytes;
  }
  out.push(current);
  return out.join('\r\n ');
}

function stamp(iso: string): string {
  return iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function day(iso: string): string {
  return iso.slice(0, 10).replace(/-/g, '');
}

/** The saved calendar as an iCalendar file for downloads and subscriptions. */
export function toIcs(events: SavedEvent[], calendarName: string, now: Date): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//sleeve notes//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${escapeText(calendarName)}`];
  for (const event of events) {
    lines.push('BEGIN:VEVENT', `UID:${event.id}@sleeve-notes`, `DTSTAMP:${stamp(now.toISOString())}`);
    if (event.allDay) {
      const next = new Date(Date.parse(event.startsAt.slice(0, 10) + 'T00:00:00.000Z') + 86_400_000).toISOString();
      lines.push(`DTSTART;VALUE=DATE:${day(event.startsAt)}`, `DTEND;VALUE=DATE:${day(next)}`);
    } else {
      lines.push(`DTSTART:${stamp(event.startsAt)}`);
    }
    lines.push(`SUMMARY:${escapeText(event.artists.length ? event.artists.join(', ') : event.title)}`);
    const location = [event.venue, event.city].filter(Boolean).join(', ');
    if (location) lines.push(`LOCATION:${escapeText(location)}`);
    if (event.url) lines.push(`URL:${event.url}`);
    if (event.note) lines.push(`DESCRIPTION:${escapeText(event.note)}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
