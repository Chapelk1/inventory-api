import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import SqliteClient from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";

export function openDatabase(path: string) {
  // better-sqlite3 does not create missing parent directories.
  mkdirSync(dirname(path), { recursive: true });

  const client = new SqliteClient(path);
  client.pragma("journal_mode = WAL");

  return drizzle({ client });
}
