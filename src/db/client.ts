import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

export interface Db {
  dialect: "sqlite" | "postgres";
  exec(sql: string): Promise<void>;
  all<T>(sql: string, params?: unknown[]): Promise<T[]>;
  get<T>(sql: string, params?: unknown[]): Promise<T | undefined>;
  run(sql: string, params?: unknown[]): Promise<void>;
  close(): Promise<void>;
}

type PgPool = {
  query: (text: string, values?: unknown[]) => Promise<{ rows: unknown[] }>;
  end: () => Promise<void>;
};

export async function openDatabase(databaseUrl: string): Promise<Db> {
  if (databaseUrl.startsWith("postgres://") || databaseUrl.startsWith("postgresql://")) {
    return openPostgres(databaseUrl);
  }
  return openSqlite(databaseUrl);
}

function openSqlite(databaseUrl: string): Db {
  const file = sqlitePath(databaseUrl);
  if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  return {
    dialect: "sqlite",
    async exec(sql) {
      db.exec(sql);
    },
    async all<T>(sql: string, params: unknown[] = []) {
      return db.prepare(sql).all(...(params as SQLInputValue[])).map((row) => ({ ...(row as object) })) as T[];
    },
    async get<T>(sql: string, params: unknown[] = []) {
      const row = db.prepare(sql).get(...(params as SQLInputValue[]));
      return row ? ({ ...(row as object) } as T) : undefined;
    },
    async run(sql, params = []) {
      db.prepare(sql).run(...(params as SQLInputValue[]));
    },
    async close() {
      db.close();
    },
  };
}

async function openPostgres(databaseUrl: string): Promise<Db> {
  const pg = (await import("pg")) as { Pool: new (opts: { connectionString: string }) => PgPool };
  const pool = new pg.Pool({ connectionString: databaseUrl });
  return {
    dialect: "postgres",
    async exec(sql) {
      await pool.query(toPostgres(sql));
    },
    async all<T>(sql: string, params: unknown[] = []) {
      const result = await pool.query(toPostgres(sql), params);
      return result.rows as T[];
    },
    async get<T>(sql: string, params: unknown[] = []) {
      const result = await pool.query(toPostgres(sql), params);
      return result.rows[0] as T | undefined;
    },
    async run(sql, params = []) {
      await pool.query(toPostgres(sql), params);
    },
    async close() {
      await pool.end();
    },
  };
}

export function sqlitePath(databaseUrl: string): string {
  if (databaseUrl === ":memory:" || databaseUrl === "file::memory:") return ":memory:";
  if (databaseUrl.startsWith("file:")) return databaseUrl.slice("file:".length);
  return databaseUrl;
}

export function toPostgres(sql: string): string {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}
