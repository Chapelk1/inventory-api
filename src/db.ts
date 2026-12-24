import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import SqliteClient from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

const migrationsFolder = join(import.meta.dirname, "migrations");

export type Database = ReturnType<typeof openDatabase>;

export function openDatabase(path: string) {
  // better-sqlite3 does not create missing parent directories.
  mkdirSync(dirname(path), { recursive: true });

  const client = new SqliteClient(path);
  client.pragma("journal_mode = WAL");

  const db = drizzle({ client });
  migrate(db, { migrationsFolder });

  return db;
}
