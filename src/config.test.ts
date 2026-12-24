import { expect, test } from "vitest";
import { loadConfig } from "./config.ts";

test("defaults apply when no variables are set", () => {
  expect(loadConfig({})).toEqual({
    port: 3000,
    databasePath: "data/inventory.db",
    cookieSecure: true,
  });
});

test("variables override the defaults", () => {
  expect(
    loadConfig({
      PORT: "8080",
      DATABASE_PATH: "tmp/shop.db",
      COOKIE_SECURE: "false",
    }),
  ).toEqual({
    port: 8080,
    databasePath: "tmp/shop.db",
    cookieSecure: false,
  });
});

test("empty variables count as unset", () => {
  expect(
    loadConfig({ PORT: "", DATABASE_PATH: "", COOKIE_SECURE: "" }),
  ).toEqual({
    port: 3000,
    databasePath: "data/inventory.db",
    cookieSecure: true,
  });
});

test.each(["abc", "0", "65536", "80.5", "-1"])(
  "PORT=%s is rejected",
  (port) => {
    expect(() => loadConfig({ PORT: port })).toThrow(/PORT/);
  },
);

test("COOKIE_SECURE=true is accepted", () => {
  expect(loadConfig({ COOKIE_SECURE: "true" }).cookieSecure).toBe(true);
});

test.each(["TRUE", "1", "yes", " false"])(
  "COOKIE_SECURE=%s is rejected",
  (value) => {
    expect(() => loadConfig({ COOKIE_SECURE: value })).toThrow(/COOKIE_SECURE/);
  },
);
