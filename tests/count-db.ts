import type { Database, Statement } from '../server/db.ts';

/** Records each executed statement by its leading SQL keyword. */
export function countingDatabase(database: Database) {
  const operations: string[] = [];
  const wrap = (statement: Statement, keyword: string): Statement => ({
    bind: (...values) => wrap(statement.bind(...values), keyword),
    first: () => { operations.push(keyword); return statement.first(); },
    run: () => { operations.push(keyword); return statement.run(); },
    all: () => { operations.push(keyword); return statement.all!(); },
  });
  const counted: Database = {
    exec: sql => { operations.push('EXEC'); return database.exec(sql); },
    prepare: sql => wrap(database.prepare(sql), sql.trim().split(/\s+/)[0].toUpperCase()),
  };
  return { database: counted, operations };
}
