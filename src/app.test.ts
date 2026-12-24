import { createHash } from "node:crypto";
import express from "express";
import request from "supertest";
import { afterEach, expect, onTestFinished, test, vi } from "vitest";
import { createApp, errorHandler } from "./app.ts";
import { openDatabase } from "./db.ts";
import { employees, sessions } from "./schema.ts";

const credentials = {
  email: "ann@example.com",
  password: "correct horse battery",
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function setUp({ cookieSecure = true } = {}) {
  const db = openDatabase(":memory:");
  onTestFinished(() => {
    db.$client.close();
  });

  return { app: createApp({ db, cookieSecure }), db };
}

function sessionToken(response: request.Response): string {
  const match = /^session=([^;]+)/.exec(response.get("Set-Cookie")?.[0] ?? "");
  if (!match) {
    throw new Error("The response does not set a session cookie");
  }

  return match[1];
}

test("GET /health reports that the server is running", async () => {
  const { app } = setUp();

  const response = await request(app).get("/health");

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ status: "ok" });
});

test("an unknown path returns a JSON 404 error", async () => {
  const { app } = setUp();

  const response = await request(app).get("/missing");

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

test("POST /register returns the new Employee", async () => {
  const { app } = setUp();

  const response = await request(app).post("/register").send(credentials);

  expect(response.status).toBe(201);
  expect(response.body).toEqual({ id: 1, email: "ann@example.com" });
});

test("registration sets a session cookie for seven days", async () => {
  vi.useFakeTimers({
    toFake: ["Date"],
    now: new Date("2026-01-01T00:00:00.000Z"),
  });
  const { app } = setUp({ cookieSecure: true });

  const response = await request(app).post("/register").send(credentials);

  const cookies = response.get("Set-Cookie") ?? [];
  expect(cookies).toHaveLength(1);
  const [value, ...attributes] = cookies[0].split("; ");
  // 256 random bits in base64url.
  expect(value).toMatch(/^session=[\w-]{43}$/);
  expect(attributes.sort()).toEqual([
    "Expires=Thu, 08 Jan 2026 00:00:00 GMT",
    "HttpOnly",
    "Max-Age=604800",
    "Path=/",
    "SameSite=Lax",
    "Secure",
  ]);
});

test("the session cookie is not Secure when the configuration turns it off", async () => {
  const { app } = setUp({ cookieSecure: false });

  const response = await request(app).post("/register").send(credentials);

  expect(response.get("Set-Cookie")?.[0]).toMatch(/^session=/);
  expect(response.get("Set-Cookie")?.[0]).not.toMatch(/; Secure/i);
});

test("registration stores a Session that expires in seven days", async () => {
  vi.useFakeTimers({
    toFake: ["Date"],
    now: new Date("2026-01-01T00:00:00.000Z"),
  });
  const { app, db } = setUp();

  const response = await request(app).post("/register").send(credentials);

  expect(db.select().from(sessions).all()).toEqual([
    {
      tokenHash: createHash("sha256")
        .update(sessionToken(response))
        .digest("hex"),
      employeeId: response.body.id,
      expiresAt: new Date("2026-01-08T00:00:00.000Z"),
    },
  ]);
});

test("the database contains neither the raw token nor the raw password", async () => {
  const { app, db } = setUp();

  const response = await request(app).post("/register").send(credentials);

  const file = db.$client.serialize();
  expect(file.includes("ann@example.com")).toBe(true);
  expect(file.includes(sessionToken(response))).toBe(false);
  expect(file.includes(credentials.password)).toBe(false);
});

test("equal passwords are stored as different scrypt hashes with their parameters", async () => {
  const { app, db } = setUp();

  await request(app).post("/register").send(credentials);
  await request(app)
    .post("/register")
    .send({ ...credentials, email: "bob@example.com" });

  const [ann, bob] = db.select().from(employees).all();
  expect(ann.passwordHash).toMatch(
    /^\$scrypt\$ln=\d+,r=\d+,p=\d+\$[\w+/]+\$[\w+/]+$/,
  );
  expect(ann.passwordHash).not.toBe(bob.passwordHash);
});

test("deleting an Employee deletes their Sessions and never frees the id", async () => {
  const { app, db } = setUp();
  await request(app).post("/register").send(credentials);

  db.delete(employees).run();
  const remainingSessions = db.select().from(sessions).all();
  const response = await request(app).post("/register").send(credentials);

  expect(remainingSessions).toEqual([]);
  expect(response.status).toBe(201);
  expect(response.body.id).toBe(2);
});

test("registration trims and lower-cases the email", async () => {
  const { app } = setUp();

  const response = await request(app)
    .post("/register")
    .send({ ...credentials, email: "  Ann@Example.COM " });

  expect(response.status).toBe(201);
  expect(response.body.email).toBe("ann@example.com");
});

test.each([
  ["12 characters", "a".repeat(12)],
  ["128 characters", "a".repeat(128)],
  ["12 characters with the outer spaces", " ten chars  "],
  ["128 characters outside the basic plane", "🔑".repeat(128)],
])("a password of %s is accepted", async (_description, password) => {
  const { app } = setUp();

  const response = await request(app)
    .post("/register")
    .send({ ...credentials, password });

  expect(response.status).toBe(201);
});

test.each([
  ["an email without @", { ...credentials, email: "ann.example.com" }],
  ["an email without a local part", { ...credentials, email: "@example.com" }],
  ["an email without a domain", { ...credentials, email: "ann@" }],
  ["an email with two @", { ...credentials, email: "ann@bob@example.com" }],
  ["an email with an inner space", { ...credentials, email: "a nn@shop.com" }],
  ["a blank email", { ...credentials, email: "  " }],
  ["a password of 11 characters", { ...credentials, password: "a".repeat(11) }],
  [
    "a password of 129 characters",
    { ...credentials, password: "a".repeat(129) },
  ],
  ["no email", { password: credentials.password }],
  ["no password", { email: credentials.email }],
  ["an email that is not a string", { ...credentials, email: 42 }],
  [
    "a password that is not a string",
    { ...credentials, password: Array(12).fill("a") },
  ],
  ["an array instead of an object", [credentials]],
  ["no body", undefined],
])("registration with %s is rejected", async (_description, body) => {
  const { app, db } = setUp();

  const response = await request(app).post("/register").send(body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: "VALIDATION_ERROR", message: expect.any(String) },
  });
  expect(response.get("Set-Cookie")).toBeUndefined();
  expect(db.select().from(employees).all()).toEqual([]);
});

test("malformed JSON is a validation error and is not logged", async () => {
  const consoleError = vi.spyOn(console, "error").mockReturnValue();
  const { app } = setUp();

  const response = await request(app)
    .post("/register")
    .type("json")
    .send('{"email": "ann@example.com", "password": ');

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: "VALIDATION_ERROR", message: expect.any(String) },
  });
  expect(consoleError).not.toHaveBeenCalled();
});

test("an email that is already registered is a conflict in any spelling", async () => {
  const { app, db } = setUp();
  await request(app).post("/register").send(credentials);

  const response = await request(app)
    .post("/register")
    .send({ ...credentials, email: " ANN@example.com " });

  expect(response.status).toBe(409);
  expect(response.body).toEqual({
    error: { code: "EMAIL_TAKEN", message: expect.any(String) },
  });
  expect(response.get("Set-Cookie")).toBeUndefined();
  expect(db.select().from(sessions).all()).toHaveLength(1);
});

test("of two simultaneous registrations with one email only one succeeds", async () => {
  const { app } = setUp();

  const responses = await Promise.all([
    request(app).post("/register").send(credentials),
    request(app).post("/register").send(credentials),
  ]);

  expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
});
