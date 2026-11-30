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
