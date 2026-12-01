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

/** Rejects statements that bind more than `limit` values, as Spacefast's database broker does (256). */
export function paramLimitedDatabase(database: Database, limit: number): Database {
  const wrap = (statement: Statement): Statement => ({
    bind: (...values) => {
      if (values.length > limit) throw new Error(`Database statement has ${values.length} bound parameters; the limit is ${limit}.`);
      return wrap(statement.bind(...values));
    },
    first: () => statement.first(),
    run: () => statement.run(),
    all: () => statement.all!(),
  });
  return { exec: sql => database.exec(sql), prepare: sql => wrap(database.prepare(sql)) };
}
