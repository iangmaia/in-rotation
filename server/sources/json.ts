/** Small readers for untrusted JSON. */
export type Json = Record<string, unknown>;

export function obj(value: unknown): Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Json : {};
}

export function arr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function str(value: unknown): string {
  return typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';
}

/** A non-empty string, or null. */
export function opt(value: unknown): string | null {
  const text = str(value).trim();
  return text ? text : null;
}

/** An ISO-8601 UTC string, or null for anything that isn't a date. */
export function iso(value: unknown): string | null {
  // Graph API writes offsets as +0000; Date wants +00:00.
  const text = str(value).replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  if (!text) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
