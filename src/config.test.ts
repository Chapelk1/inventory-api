import { expect, test } from "vitest";
import { loadConfig } from "./config.ts";

test("defaults apply when no variables are set", () => {
  expect(loadConfig({})).toEqual({
    port: 3000,
    databasePath: "data/inventory.db",
  });
});

test("variables override the defaults", () => {
  expect(loadConfig({ PORT: "8080", DATABASE_PATH: "tmp/shop.db" })).toEqual({
    port: 8080,
    databasePath: "tmp/shop.db",
  });
});

test("empty variables count as unset", () => {
  expect(loadConfig({ PORT: "", DATABASE_PATH: "" })).toEqual({
    port: 3000,
    databasePath: "data/inventory.db",
  });
});

test.each(["abc", "0", "65536", "80.5", "-1"])(
  "PORT=%s is rejected",
  (port) => {
    expect(() => loadConfig({ PORT: port })).toThrow(/PORT/);
  },
);
