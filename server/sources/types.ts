import type { FeedConfig } from '../../config/schema.ts';
import type { Database } from '../db.ts';
import type { FeedItem, ItemKind, PostItem, SourceId } from '../../shared/types.ts';
import type { Fetcher } from './http.ts';

/** Secrets and bindings. Every key except DB is optional and turns a source on. */
export interface FeedEnv {
  DB: Database;
  LASTFM_API_KEY?: string;
  TICKETMASTER_API_KEY?: string;
  INSTAGRAM_ACCESS_TOKEN?: string;
  INSTAGRAM_USER_ID?: string;
  INSTAGRAM_GRAPH_VERSION?: string;
  DISCOGS_TOKEN?: string;
  ANTHROPIC_API_KEY?: string;
  /** Model for finding concert dates in posts. Defaults to claude-opus-5-5. */
  ANTHROPIC_MODEL?: string;
}

/** What a source gets. The optional members come from the database; refresh fills them in. */
export interface SourceContext {
  config: FeedConfig;
  env: FeedEnv;
  fetch: Fetcher;
  now: Date;
  knownIds?: (ids: string[]) => Promise<Set<string>>;
  recentPosts?: (limit: number) => Promise<PostItem[]>;
  cache?: { get<T>(key: string): Promise<T | null>; set(key: string, value: unknown, ttlMs: number): Promise<void> };
}

export interface SourceResult {
  items: FeedItem[];
  /** When set, this source's stored items of these kinds that aren't in `items` are removed. */
  replaceKinds?: ItemKind[];
  /** Per-account or per-feed failures; the rest of the result still counts. */
  errors: string[];
  /** Runs after `items` are stored, for bookkeeping that must not happen if saving fails. */
  afterSave?: () => Promise<void>;
}

export interface Source {
  id: SourceId;
  intervalMinutes: number;
  enabled(ctx: SourceContext): boolean;
  run(ctx: SourceContext): Promise<SourceResult>;
}
