import type { ConcertItem, FeedItem, ItemKind, NowPlaying, SavedEvent, SourceId, SourceStatus, WishItem } from '../shared/types.ts';

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  if (!response.ok) throw new ApiError(response.status, `Request failed (${response.status}).`);
  if (response.status === 204) return undefined as T;
  if (!(response.headers.get('content-type') ?? '').includes('application/json')) throw new ApiError(response.status, 'Unexpected response.');
  return response.json() as Promise<T>;
}

export function getFeed(kinds: ItemKind[] | null, before: string | null): Promise<{ items: FeedItem[]; next: string | null }> {
  const params = new URLSearchParams();
  if (kinds) params.set('kinds', kinds.join(','));
  if (before) params.set('before', before);
  return request(`/api/feed${params.size ? `?${params}` : ''}`);
}

export function getWishlist(): Promise<{ items: WishItem[] }> { return request('/api/wishlist'); }
export function getConcerts(): Promise<{ suggestions: ConcertItem[]; calendar: SavedEvent[] | null }> { return request('/api/concerts'); }
export function getNowPlaying(): Promise<{ nowPlaying: NowPlaying | null }> { return request('/api/now-playing'); }
export function getStatus(): Promise<{ version: string; sources: SourceStatus[]; enabled: SourceId[] }> { return request('/api/status'); }

// Owner calls. Spacefast keeps /api/owner/* private; a visitor gets its 403 sign-in page instead.
const JSON_HEADERS = { 'content-type': 'application/json' };

/** True only for the signed-in owner. */
export async function getOwnerSession(): Promise<boolean> {
  try { return (await request<{ owner?: boolean }>('/api/owner/session')).owner === true; } catch { return false; }
}

export function getOwnerCalendar(): Promise<{ events: SavedEvent[]; subscribeUrl: string }> { return request('/api/owner/calendar'); }

export function saveSuggestion(suggestionId: string): Promise<{ event: SavedEvent }> {
  return request('/api/owner/events', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ suggestionId }) });
}

export interface NewShow { title: string; startsAt: string; allDay: boolean; venue?: string; city?: string; url?: string; note?: string }

export async function addShow(show: NewShow): Promise<{ event: SavedEvent } | { problems: string[] }> {
  const response = await fetch('/api/owner/events', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(show) });
  if (response.status === 400) return { problems: ((await response.json()) as { problems: string[] }).problems };
  if (!response.ok) throw new ApiError(response.status, `Request failed (${response.status}).`);
  return response.json() as Promise<{ event: SavedEvent }>;
}

export function removeShow(id: string): Promise<void> { return request(`/api/owner/events/${encodeURIComponent(id)}`, { method: 'DELETE' }); }
export function hideSuggestion(id: string): Promise<void> { return request('/api/owner/dismiss', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ id }) }); }
export function newSubscribeLink(): Promise<{ subscribeUrl: string }> { return request('/api/owner/calendar-token', { method: 'POST', headers: JSON_HEADERS, body: '{}' }); }
