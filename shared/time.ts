/** Time-zone arithmetic with Intl only, so it runs in the browser and the worker alike. */
export interface LocalTime { year: number; month: number; day: number; hour: number; minute: number; second: number }

function partsInZone(epochMs: number, timeZone: string): LocalTime {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(epochMs));
  const get = (type: string) => Number(parts.find(part => part.type === type)?.value);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute'), second: get('second') };
}

function asUtc(local: LocalTime): number {
  return Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second);
}

/** The instant a wall-clock time in `timeZone` names. Throws RangeError for an unknown zone. */
export function zonedToUtc(local: LocalTime, timeZone: string): Date {
  const wanted = asUtc(local);
  let guess = wanted;
  // Two passes settle the offset, including across a DST change.
  for (let pass = 0; pass < 2; pass++) guess = wanted - (asUtc(partsInZone(guess, timeZone)) - guess);
  return new Date(guess);
}

/** "YYYY-MM-DD" of an instant as seen in `timeZone`. */
export function dayInZone(iso: string, timeZone: string): string {
  const { year, month, day } = partsInZone(Date.parse(iso), timeZone);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
