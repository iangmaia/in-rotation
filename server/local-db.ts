// Local development/testing only. Never import this Node adapter from function.ts: the worker bundle has no node:sqlite.
import { chmodSync, closeSync, mkdirSync, openSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite';
import type { Database, Statement } from './db.ts';

class LocalStatement implements Statement {
  constructor(private statement: StatementSync, private values: SQLInputValue[] = []) {}
  bind(...values: unknown[]): Statement {
    const parameters = values.map(value => {
      if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint') return value;
      if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
      throw new TypeError('Unsupported database parameter.');
    });
    return new LocalStatement(this.statement, parameters);
  }
  async first<T>(): Promise<T | null> { return (this.statement.get(...this.values) as T | undefined) ?? null; }
  async all<T>(): Promise<{ results: T[] }> { return { results: this.statement.all(...this.values) as T[] }; }
  async run(): Promise<{ meta: { changes: number } }> { return { meta: { changes: Number(this.statement.run(...this.values).changes) } }; }
}

export class LocalDatabase implements Database {
  private db: DatabaseSync;
  constructor(path = ':memory:') {
    if (path !== ':memory:') {
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
      closeSync(openSync(path, 'a', 0o600));
      chmodSync(path, 0o600);
    }
    this.db = new DatabaseSync(path, { timeout: 5_000 });
    this.db.exec('PRAGMA journal_mode = WAL');
  }
  prepare(sql: string): Statement { return new LocalStatement(this.db.prepare(sql)); }
  async exec(sql: string): Promise<void> { this.db.exec(sql); }
  close(): void { this.db.close(); }
}
