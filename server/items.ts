import { all, changes, isDuplicate, type Database } from './db.ts';
import type { FeedItem, ItemKind, SavedEvent, SourceId, SourceStatus } from '../shared/types.ts';

// Portable between Spacefast's MySQL and local SQLite: no upsert syntax, no
// CREATE INDEX, literal LIMITs. Times are ISO-8601 UTC strings, so string order
// is time order.
const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS ir_items (id VARCHAR(191) PRIMARY KEY, source VARCHAR(32) NOT NULL, kind VARCHAR(16) NOT NULL, at VARCHAR(32) NOT NULL, payload MEDIUMTEXT NOT NULL, seen_at VARCHAR(32) NOT NULL)',
  'CREATE TABLE IF NOT EXISTS ir_runs (source VARCHAR(32) PRIMARY KEY, payload MEDIUMTEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS ir_cache (cache_key VARCHAR(191) PRIMARY KEY, payload MEDIUMTEXT NOT NULL, expires_at BIGINT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS ir_events (id VARCHAR(191) PRIMARY KEY, starts_at VARCHAR(32) NOT NULL, payload MEDIUMTEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS ir_dismissed (id VARCHAR(191) PRIMARY KEY, dismissed_at VARCHAR(32) NOT NULL)',
  'CREATE TABLE IF NOT EXISTS ir_settings (setting_key VARCHAR(191) PRIMARY KEY, payload MEDIUMTEXT NOT NULL)',
];

const ready = new WeakMap<Database, Promise<void>>();
const MAX_ID = 180;

function fnv1a64(value: string): string {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(value)) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  return hash.toString(16).padStart(16, '0');
}

/** Ids fit a MySQL VARCHAR(191) key: long ones keep a readable prefix plus a hash of the whole. */
export function storageId(id: string): string {
  return id.length <= MAX_ID ? id : `${id.slice(0, MAX_ID - 20)}#${fnv1a64(id)}`;
}
// Spacefast's database broker rejects a statement that binds more than 256 values.
const MAX_BOUND = 256;
const CHUNK = 100;
const INSERT_BATCH = Math.floor(MAX_BOUND / 6); // six values per item row
const DAY = 24 * 60 * 60 * 1000;

/** Creates the tables once per database binding. A failed attempt is retried on the next call. */
export function ensureSchema(db: Database): Promise<void> {
  let promise = ready.get(db);
  if (!promise) {
    promise = (async () => { for (const sql of SCHEMA) await db.exec(sql); })();
    promise.catch(() => ready.delete(db));
    ready.set(db, promise);
  }
  return promise;
}

function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ');
}

function chunks<T>(values: T[]): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < values.length; index += CHUNK) result.push(values.slice(index, index + CHUNK));
  return result;
}

/** UPDATE, then INSERT when nothing matched. MySQL reports 0 for an unchanged row, which the duplicate check absorbs. */
async function upsert(db: Database, table: string, keyColumn: string, key: string, values: Record<string, string | number>): Promise<'inserted' | 'updated'> {
  const columns = Object.keys(values);
  const update = () => db.prepare(`UPDATE ${table} SET ${columns.map(column => `${column} = ?`).join(', ')} WHERE ${keyColumn} = ?`).bind(...columns.map(column => values[column]), key).run();
  if (changes(await update()) > 0) return 'updated';
  try {
    await db.prepare(`INSERT INTO ${table} (${keyColumn}, ${columns.join(', ')}) VALUES (${placeholders(columns.length + 1)})`).bind(key, ...columns.map(column => values[column])).run();
    return 'inserted';
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    await update();
    return 'updated';
  }
}

/** Stores items, writing only new or changed ones. Returns how many were new. */
export async function saveItems(db: Database, items: FeedItem[], now: Date): Promise<number> {
  await ensureSchema(db);
  const unique = [...new Map(items.map(item => [storageId(item.id), { ...item, id: storageId(item.id) }])).values()];
  const stored = new Map<string, string>();
  for (const group of chunks(unique.map(item => item.id))) {
    const rows = await all<{ id: string; payload: string }>(db.prepare(`SELECT id, payload FROM ir_items WHERE id IN (${placeholders(group.length)})`).bind(...group));
    for (const row of rows) stored.set(row.id, row.payload);
  }
  const fresh = unique.filter(item => !stored.has(item.id));
  const changed = unique.filter(item => stored.has(item.id) && stored.get(item.id) !== JSON.stringify(item));
  let inserted = 0;
  // New items go in as multi-row INSERTs: a first import can be hundreds of rows, and each
  // statement is a round trip to the database. A batch that collides falls back to one row at a time.
  for (let index = 0; index < fresh.length; index += INSERT_BATCH) {
    const batch = fresh.slice(index, index + INSERT_BATCH);
    const rows = batch.flatMap(item => [item.id, item.source, item.kind, item.at, JSON.stringify(item), now.toISOString()]);
    try {
      await db.prepare(`INSERT INTO ir_items (id, source, kind, at, payload, seen_at) VALUES ${batch.map(() => '(?, ?, ?, ?, ?, ?)').join(', ')}`).bind(...rows).run();
      inserted += batch.length;
    } catch (error) {
      if (!isDuplicate(error)) throw error;
      for (const item of batch) {
        try {
          await db.prepare('INSERT INTO ir_items (id, source, kind, at, payload, seen_at) VALUES (?, ?, ?, ?, ?, ?)').bind(item.id, item.source, item.kind, item.at, JSON.stringify(item), now.toISOString()).run();
          inserted++;
        } catch (rowError) {
          if (!isDuplicate(rowError)) throw rowError;
          changed.push(item);
        }
      }
    }
  }
  for (const item of changed) {
    await db.prepare('UPDATE ir_items SET source = ?, kind = ?, at = ?, payload = ? WHERE id = ?').bind(item.source, item.kind, item.at, JSON.stringify(item), item.id).run();
  }
  return inserted;
}

/** Stores items, then removes this source's items of these kinds that are no longer listed. */
export async function replaceItems(db: Database, source: SourceId, kinds: ItemKind[], items: FeedItem[], now: Date): Promise<number> {
  const inserted = await saveItems(db, items, now);
  if (!kinds.length) return inserted;
  const keep = new Set(items.map(item => storageId(item.id)));
  const rows = await all<{ id: string }>(db.prepare(`SELECT id FROM ir_items WHERE source = ? AND kind IN (${placeholders(kinds.length)})`).bind(source, ...kinds));
  for (const group of chunks(rows.map(row => row.id).filter(id => !keep.has(id)))) {
    await db.prepare(`DELETE FROM ir_items WHERE id IN (${placeholders(group.length)})`).bind(...group).run();
  }
  return inserted;
}

/** Which of these ids are stored, answered in the ids as given. */
export async function existingIds(db: Database, ids: string[]): Promise<Set<string>> {
  await ensureSchema(db);
  const byKey = new Map(ids.map(id => [storageId(id), id]));
  const found = new Set<string>();
  for (const group of chunks([...byKey.keys()])) {
    const rows = await all<{ id: string }>(db.prepare(`SELECT id FROM ir_items WHERE id IN (${placeholders(group.length)})`).bind(...group));
    for (const row of rows) found.add(byKey.get(row.id) ?? row.id);
  }
  return found;
}

export async function getItem(db: Database, id: string): Promise<FeedItem | null> {
  await ensureSchema(db);
  const row = await db.prepare('SELECT payload FROM ir_items WHERE id = ?').bind(storageId(id)).first<{ payload: string }>();
  return row ? JSON.parse(row.payload) as FeedItem : null;
}

export async function listItems(db: Database, q: { kinds: ItemKind[]; before?: string; after?: string; order: 'asc' | 'desc'; limit: number }): Promise<FeedItem[]> {
  await ensureSchema(db);
  if (!q.kinds.length) return [];
  const limit = Number.isFinite(q.limit) ? Math.min(100, Math.max(1, Math.trunc(q.limit))) : 1;
  const where = [`kind IN (${placeholders(q.kinds.length)})`];
  const values: string[] = [...q.kinds];
  if (q.before) {
    // "at|id" pages exactly; a bare time is accepted too.
    const [at, id] = q.before.split('|');
    if (id) { where.push('(at < ? OR (at = ? AND id < ?))'); values.push(at, at, id); } else { where.push('at < ?'); values.push(at); }
  }
  if (q.after) { where.push('at > ?'); values.push(q.after); }
  const direction = q.order === 'asc' ? 'ASC' : 'DESC';
  const rows = await all<{ payload: string }>(db.prepare(`SELECT payload FROM ir_items WHERE ${where.join(' AND ')} ORDER BY at ${direction}, id ${direction} LIMIT ${limit}`).bind(...values));
  return rows.map(row => JSON.parse(row.payload) as FeedItem);
}

/** Drops old posts and listening, and concerts that are over. Saved events and dismissals stay. */
export async function prune(db: Database, now: Date): Promise<void> {
  await ensureSchema(db);
  await db.prepare("DELETE FROM ir_items WHERE kind IN ('post', 'listen') AND at < ?").bind(new Date(now.getTime() - 120 * DAY).toISOString()).run();
  await db.prepare("DELETE FROM ir_items WHERE kind = 'concert' AND at < ?").bind(new Date(now.getTime() - 2 * DAY).toISOString()).run();
}

export async function recordRun(db: Database, status: SourceStatus): Promise<void> {
  await ensureSchema(db);
  await upsert(db, 'ir_runs', 'source', status.source, { payload: JSON.stringify(status) });
}

export async function listRuns(db: Database): Promise<SourceStatus[]> {
  await ensureSchema(db);
  const rows = await all<{ payload: string }>(db.prepare('SELECT payload FROM ir_runs ORDER BY source'));
  return rows.map(row => JSON.parse(row.payload) as SourceStatus);
}

export async function cacheGet<T>(db: Database, key: string, now: Date): Promise<T | null> {
  await ensureSchema(db);
  const row = await db.prepare('SELECT payload, expires_at FROM ir_cache WHERE cache_key = ?').bind(key).first<{ payload: string; expires_at: number | string }>();
  return row && Number(row.expires_at) > now.getTime() ? JSON.parse(row.payload) as T : null;
}

export async function cacheSet(db: Database, key: string, value: unknown, ttlMs: number, now: Date): Promise<void> {
  await ensureSchema(db);
  await upsert(db, 'ir_cache', 'cache_key', key, { payload: JSON.stringify(value), expires_at: now.getTime() + ttlMs });
}

export async function saveEvent(db: Database, event: SavedEvent): Promise<void> {
  await ensureSchema(db);
  await upsert(db, 'ir_events', 'id', event.id, { starts_at: event.startsAt, payload: JSON.stringify(event) });
}

export async function deleteEvent(db: Database, id: string): Promise<boolean> {
  await ensureSchema(db);
  return changes(await db.prepare('DELETE FROM ir_events WHERE id = ?').bind(id).run()) > 0;
}

export async function listEvents(db: Database, from?: string): Promise<SavedEvent[]> {
  await ensureSchema(db);
  const statement = from
    ? db.prepare('SELECT payload FROM ir_events WHERE starts_at >= ? ORDER BY starts_at ASC, id ASC').bind(from)
    : db.prepare('SELECT payload FROM ir_events ORDER BY starts_at ASC, id ASC');
  return (await all<{ payload: string }>(statement)).map(row => JSON.parse(row.payload) as SavedEvent);
}

export async function dismiss(db: Database, id: string, now: Date): Promise<void> {
  await ensureSchema(db);
  await upsert(db, 'ir_dismissed', 'id', id, { dismissed_at: now.toISOString() });
}

export async function dismissedIds(db: Database): Promise<Set<string>> {
  await ensureSchema(db);
  return new Set((await all<{ id: string }>(db.prepare('SELECT id FROM ir_dismissed'))).map(row => row.id));
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The secret in the calendar subscribe link. Created on first use; `rotate` replaces it. */
export async function calendarToken(db: Database, rotate = false): Promise<string> {
  await ensureSchema(db);
  if (!rotate) {
    const row = await db.prepare("SELECT payload FROM ir_settings WHERE setting_key = 'calendar_token'").first<{ payload: string }>();
    if (row) return JSON.parse(row.payload) as string;
  }
  const token = randomToken();
  await upsert(db, 'ir_settings', 'setting_key', 'calendar_token', { payload: JSON.stringify(token) });
  return token;
}

/** Takes a named lock until `ttlMs` from now. False while someone else holds an unexpired one. */
export async function acquireLock(db: Database, name: string, ttlMs: number, now: Date): Promise<boolean> {
  await ensureSchema(db);
  const key = `lock:${name}`;
  const expires = now.getTime() + ttlMs;
  try {
    await db.prepare('INSERT INTO ir_cache (cache_key, payload, expires_at) VALUES (?, ?, ?)').bind(key, 'true', expires).run();
    return true;
  } catch (error) {
    if (!isDuplicate(error)) throw error;
  }
  // The row exists: take it over only if it has expired. Exactly one caller's UPDATE can match.
  return changes(await db.prepare('UPDATE ir_cache SET expires_at = ? WHERE cache_key = ? AND expires_at <= ?').bind(expires, key, now.getTime()).run()) > 0;
}

export async function releaseLock(db: Database, name: string): Promise<void> {
  await ensureSchema(db);
  await db.prepare('DELETE FROM ir_cache WHERE cache_key = ?').bind(`lock:${name}`).run();
}
