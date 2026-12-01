/**
 * Stands in for `node:sqlite` in the demo build: the same DatabaseSync /
 * statement API the server uses, backed by sql.js (SQLite compiled to plain
 * JavaScript) so server/db.ts runs unchanged in a browser.
 */

interface SqlJsStatement {
  bind(params: unknown[]): boolean;
  step(): boolean;
  getAsObject(): Record<string, unknown>;
  free(): boolean;
}
interface SqlJsDatabase {
  exec(sql: string): { columns: string[]; values: unknown[][] }[];
  prepare(sql: string): SqlJsStatement;
  getRowsModified(): number;
  export(): Uint8Array;
  close(): void;
}
export interface SqlJs {
  Database: new (data?: Uint8Array) => SqlJsDatabase;
}

export type SQLInputValue = null | number | bigint | string | Uint8Array;

let engine: SqlJs | null = null;
let nextBytes: Uint8Array | null = null;

/** Hand over the loaded engine, and optionally a saved database for the next open. */
export function provideSqlJs(sqljs: SqlJs, bytes: Uint8Array | null) {
  engine = sqljs;
  nextBytes = bytes;
}

export class DatabaseSync {
  raw: SqlJsDatabase;

  constructor(_file: string) {
    if (!engine) throw new Error('The database engine has not loaded.');
    this.raw = new engine.Database(nextBytes ?? undefined);
    nextBytes = null;
  }

  exec(sql: string) {
    this.raw.exec(sql);
  }

  prepare(sql: string) {
    return new StatementSync(this.raw, sql);
  }

  close() {
    this.raw.close();
  }

  /** Bytes of the whole database. sql.js reopens it to do this, which resets pragmas. */
  export(): Uint8Array {
    const bytes = this.raw.export();
    this.raw.exec('PRAGMA foreign_keys = ON');
    return bytes;
  }
}

/**
 * Prepared per call rather than held open: sql.js frees every open statement
 * when the database is exported, and the server caches statement objects.
 */
class StatementSync {
  db: SqlJsDatabase;
  sql: string;

  constructor(db: SqlJsDatabase, sql: string) {
    this.db = db;
    this.sql = sql;
  }

  #with<T>(params: unknown[], fn: (s: SqlJsStatement) => T): T {
    const s = this.db.prepare(this.sql);
    try {
      if (params.length) s.bind(params);
      return fn(s);
    } finally {
      s.free();
    }
  }

  all(...params: unknown[]) {
    return this.#with(params, (s) => {
      const rows: Record<string, unknown>[] = [];
      while (s.step()) rows.push(s.getAsObject());
      return rows;
    });
  }

  get(...params: unknown[]) {
    return this.#with(params, (s) => (s.step() ? s.getAsObject() : undefined));
  }

  run(...params: unknown[]) {
    this.#with(params, (s) => {
      while (s.step()) {
        /* drain */
      }
    });
    const changes = this.db.getRowsModified();
    const id = this.db.exec('SELECT last_insert_rowid()')[0].values[0][0];
    return { changes, lastInsertRowid: Number(id) };
  }
}
