import express from "express";
import request from "supertest";
import { afterEach, expect, test, vi } from "vitest";
import { createApp, errorHandler } from "./app.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

test("GET /health reports that the server is running", async () => {
  const response = await request(createApp()).get("/health");

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ status: "ok" });
});

test("an unknown path returns a JSON 404 error", async () => {
  const response = await request(createApp()).get("/missing");

  expect(response.status).toBe(404);
  expect(response.body).toEqual({
    error: { code: "NOT_FOUND", message: "Resource not found" },
  });
});

test("an unexpected error returns a JSON 500 error and is only logged on the server", async () => {
  const consoleError = vi.spyOn(console, "error").mockReturnValue();
  const failure = new Error("secret detail");
  const app = express();
  app.get("/fail", () => {
    throw failure;
  });
  app.use(errorHandler);

  const response = await request(app).get("/fail");

  expect(response.status).toBe(500);
  expect(response.body).toEqual({
    error: { code: "INTERNAL_ERROR", message: "Internal server error" },
  });
  expect(consoleError).toHaveBeenCalledWith(failure);
});
