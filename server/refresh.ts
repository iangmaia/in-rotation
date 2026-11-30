import type { FeedConfig } from '../config/schema.ts';
import type { PostItem, SourceId, SourceStatus } from '../shared/types.ts';
import type { Database } from './db.ts';
import { acquireLock, cacheGet, cacheSet, existingIds, listItems, listRuns, prune, recordRun, releaseLock, replaceItems, saveItems } from './items.ts';
import type { Fetcher } from './sources/http.ts';
import { SOURCES } from './sources/index.ts';
import type { FeedEnv, Source, SourceContext, SourceResult } from './sources/types.ts';

type Outcome = { ok: true; result: SourceResult } | { ok: false; error: string };

function withTimeout(promise: Promise<SourceResult>, ms: number): Promise<Outcome> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<Outcome>(resolve => { timer = setTimeout(() => resolve({ ok: false, error: 'timed out' }), ms); });
  const run = promise.then<Outcome, Outcome>(result => ({ ok: true, result }), error => ({ ok: false, error: error instanceof Error ? error.message : String(error) }));
  return Promise.race([run, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Runs every enabled source whose interval has passed, each within `budgetMs`, and stores what they return.
 * Only one refresh runs at a time: /api/refresh is public, so a second caller gets `busy` instead of
 * repeating the scraping and paid API calls.
 */
export async function refresh(input: { db: Database; config: FeedConfig; env: FeedEnv; fetch: Fetcher; now: Date; budgetMs: number; sources?: Source[] }): Promise<{ ran: SourceId[]; skipped: SourceId[]; failed: SourceId[]; busy?: true }> {
  const { db, sources = SOURCES } = input;
  if (!await acquireLock(db, 'refresh', input.budgetMs + 60_000, new Date())) return { ran: [], skipped: sources.map(source => source.id), failed: [], busy: true };
  try {
    return await runDue({ ...input, sources });
  } finally {
    await releaseLock(db, 'refresh');
  }
}

async function runDue(input: { db: Database; config: FeedConfig; env: FeedEnv; fetch: Fetcher; now: Date; budgetMs: number; sources: Source[] }): Promise<{ ran: SourceId[]; skipped: SourceId[]; failed: SourceId[] }> {
  const { db, config, env, fetch, now, budgetMs, sources } = input;
  const ctx: SourceContext = {
    config, env, fetch, now,
    knownIds: ids => existingIds(db, ids),
    recentPosts: async limit => await listItems(db, { kinds: ['post'], order: 'desc', limit }) as PostItem[],
    cache: { get: key => cacheGet(db, key, now), set: (key, value, ttlMs) => cacheSet(db, key, value, ttlMs, now) },
  };
  const previous = new Map((await listRuns(db)).map(run => [run.source, run]));
  const due = sources.filter(source => {
    if (!source.enabled(ctx)) return false;
    const last = previous.get(source.id)?.lastRunAt;
    return !last || now.getTime() - Date.parse(last) >= source.intervalMinutes * 60_000;
  });
  const failed: SourceId[] = [];
  await Promise.all(due.map(async source => {
    const outcome = await withTimeout(source.run(ctx), budgetMs);
    const status: SourceStatus = { source: source.id, lastRunAt: now.toISOString(), lastOkAt: previous.get(source.id)?.lastOkAt ?? null, error: null, saved: 0 };
    if (outcome.ok) {
      const { items, replaceKinds, errors } = outcome.result;
      try {
        status.saved = replaceKinds ? await replaceItems(db, source.id, replaceKinds, items, now) : await saveItems(db, items, now);
        await outcome.result.afterSave?.();
        status.lastOkAt = now.toISOString();
        status.error = errors.length ? errors.join('; ') : null;
      } catch (error) {
        status.error = `saving failed: ${error instanceof Error ? error.message : String(error)}`;
      }
    } else {
      status.error = outcome.error;
    }
    if (!outcome.ok || status.error?.startsWith('saving failed')) failed.push(source.id);
    await recordRun(db, status);
  }));
  await prune(db, now);
  const ran = due.map(source => source.id);
  return { ran, skipped: sources.map(source => source.id).filter(id => !ran.includes(id)), failed: ran.filter(id => failed.includes(id)) };
}
