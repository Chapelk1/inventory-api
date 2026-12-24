import { sql } from "drizzle-orm";
import { expect, test } from "vitest";
import { openDatabase } from "./db.ts";

test("an opened database answers a query", () => {
  const db = openDatabase(":memory:");

  expect(db.get(sql`SELECT 1 AS value`)).toEqual({ value: 1 });

  db.$client.close();
});
