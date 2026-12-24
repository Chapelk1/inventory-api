import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { expect, onTestFinished, test } from "vitest";
import { openDatabase } from "./db.ts";
import { employees } from "./schema.ts";

test("an opened database answers a query", () => {
  const db = openDatabase(":memory:");

  expect(db.get(sql`SELECT 1 AS value`)).toEqual({ value: 1 });

  db.$client.close();
});

test("data remains after the database file is closed and opened again", () => {
  const directory = mkdtempSync(join(tmpdir(), "inventory-api-"));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "inventory.db");

  const before = openDatabase(path);
  before
    .insert(employees)
    .values({
      email: "ann@example.com",
      passwordHash: "hash",
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    })
    .run();
  before.$client.close();

  const after = openDatabase(path);
  const stored = after.select().from(employees).all();
  after.$client.close();

  expect(stored).toEqual([
    {
      id: 1,
      email: "ann@example.com",
      passwordHash: "hash",
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    },
  ]);
});
