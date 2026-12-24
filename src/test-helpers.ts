import type { Express } from "express";
import request from "supertest";
import { expect, onTestFinished } from "vitest";
import { createApp } from "./app.ts";
import { openDatabase } from "./db.ts";

export const credentials = {
  email: "ann@example.com",
  password: "correct horse battery",
};

export function setUp({ cookieSecure = true } = {}) {
  const db = openDatabase(":memory:");
  onTestFinished(() => {
    db.$client.close();
  });

  return { app: createApp({ db, cookieSecure }), db };
}

export function sessionToken(response: request.Response): string {
  const match = /^session=([^;]+)/.exec(response.get("Set-Cookie")?.[0] ?? "");
  if (!match) {
    throw new Error("The response does not set a session cookie");
  }

  return match[1];
}

/** Registers an Employee and returns the Cookie header of their Session. */
export async function register(
  app: Express,
  email = credentials.email,
): Promise<string> {
  const response = await request(app)
    .post("/register")
    .send({ ...credentials, email });

  return `session=${sessionToken(response)}`;
}

export const unauthenticated = {
  error: { code: "UNAUTHENTICATED", message: expect.any(String) },
};

export const hammer = { name: "Молоток", sku: "HAM-1", unit: "pcs" };

export const validationError = {
  error: { code: "VALIDATION_ERROR", message: expect.any(String) },
};

export async function setUpWithSession() {
  const { app, db } = setUp();

  return { app, db, cookie: await register(app) };
}

export function createProduct(app: Express, cookie: string, body?: object) {
  return request(app).post("/products").set("Cookie", cookie).send(body);
}
