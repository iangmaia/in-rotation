/** The small common subset of Spacefast's D1-shaped database binding and local SQLite. */
export interface Statement {
  bind(...values: unknown[]): Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<{ meta?: { changes?: number }; changes?: number }>;
  all?<T>(): Promise<{ results: T[] }>;
}

export interface Database {
  prepare(sql: string): Statement;
  exec(sql: string): Promise<unknown>;
}

/** Rows a write touched. MySQL counts only rows whose values changed. */
export function changes(result: Awaited<ReturnType<Statement['run']>>): number {
  const count = result.meta?.changes ?? result.changes;
  if (typeof count !== 'number') throw new Error('Database did not report affected rows.');
  return count;
}

/** A primary-key collision on MySQL or SQLite, however the adapter reports it. */
export function isDuplicate(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: unknown; errno?: unknown; errcode?: unknown; message?: unknown; cause?: unknown };
  if (e.code === 'ER_DUP_ENTRY' || e.errno === 1062 || e.errcode === 1555 || e.errcode === 2067) return true;
  if (e.code === 'SQLITE_CONSTRAINT_PRIMARYKEY' || e.code === 'SQLITE_CONSTRAINT_UNIQUE') return true;
  if (typeof e.message === 'string' && (/\bDuplicate entry\b.*\bfor key\b/i.test(e.message) || /UNIQUE constraint failed: sn_/.test(e.message))) return true;
  return e.cause !== undefined && e.cause !== error && isDuplicate(e.cause);
}

export async function all<T>(statement: Statement): Promise<T[]> {
  if (!statement.all) throw new Error('Database binding cannot list rows.');
  return (await statement.all<T>()).results;
}
