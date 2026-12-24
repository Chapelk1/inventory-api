import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import express, { type Express } from "express";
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

/** Registers an Employee and returns the Cookie header of their Session. */
async function register(
  app: Express,
  email = credentials.email,
): Promise<string> {
  const response = await request(app)
    .post("/register")
    .send({ ...credentials, email });

  return `session=${sessionToken(response)}`;
}

/** Logs in on a new device and returns the Cookie header of the Session. */
async function logIn(app: Express): Promise<string> {
  const response = await request(app).post("/login").send(credentials);

  return `session=${sessionToken(response)}`;
}

const unauthenticated = {
  error: { code: "UNAUTHENTICATED", message: expect.any(String) },
};

test("GET /health reports that the server is running", async () => {
  const { app } = setUp();

  const response = await request(app).get("/health");

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ status: "ok" });
});

test("an unknown path returns a JSON 404 error with a valid Session", async () => {
  const { app } = setUp();
  const cookie = await register(app);

  const response = await request(app).get("/missing").set("Cookie", cookie);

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

test("GET /me returns the current Employee", async () => {
  const { app } = setUp();
  await register(app);
  const cookie = await register(app, "bob@example.com");

  const response = await request(app).get("/me").set("Cookie", cookie);

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ id: 2, email: "bob@example.com" });
});

test("the session cookie is found among other cookies", async () => {
  const { app } = setUp();
  const cookie = await register(app);

  const response = await request(app)
    .get("/me")
    .set("Cookie", `theme=dark; my_session=other; ${cookie}; lang=uk`);

  expect(response.status).toBe(200);
});

test.each([
  ["no cookie", "/me", undefined],
  ["an unrelated cookie", "/me", "theme=dark"],
  ["an empty session cookie", "/me", "session="],
  ["an unknown Session", "/me", "session=unknown"],
  ["no cookie", "/missing", undefined],
  ["an unknown Session", "/missing", "session=unknown"],
])(
  "a request with %s to %s is unauthenticated",
  async (_description, path, cookie) => {
    const { app } = setUp();
    await register(app);

    const response = await request(app)
      .get(path)
      .set(cookie === undefined ? {} : { Cookie: cookie });

    expect(response.status).toBe(401);
    expect(response.body).toEqual(unauthenticated);
  },
);

test("public routes work with an invalid session cookie", async () => {
  const { app } = setUp();

  const health = await request(app)
    .get("/health")
    .set("Cookie", "session=unknown");
  const registration = await request(app)
    .post("/register")
    .set("Cookie", "session=unknown")
    .send(credentials);

  expect(health.status).toBe(200);
  expect(registration.status).toBe(201);
});

test("authentication runs before the body of a protected request is parsed", async () => {
  const { app } = setUp();

  const response = await request(app)
    .post("/me")
    .type("json")
    .send('{"email": ');

  expect(response.status).toBe(401);
  expect(response.body).toEqual(unauthenticated);
});

test("deleting a Session ends access on the next request", async () => {
  const { app, db } = setUp();
  const cookie = await register(app);
  const before = await request(app).get("/me").set("Cookie", cookie);

  db.delete(sessions).run();
  const after = await request(app).get("/me").set("Cookie", cookie);

  expect(before.status).toBe(200);
  expect(after.status).toBe(401);
  expect(after.body).toEqual(unauthenticated);
});

test("a Session ends after seven days in spite of activity", async () => {
  vi.useFakeTimers({
    toFake: ["Date"],
    now: new Date("2026-01-01T00:00:00.000Z"),
  });
  const { app } = setUp();
  const cookie = await register(app);
  const getMe = () => request(app).get("/me").set("Cookie", cookie);

  vi.setSystemTime(new Date("2026-01-05T00:00:00.000Z"));
  const midway = await getMe();
  vi.setSystemTime(new Date("2026-01-07T23:59:59.999Z"));
  const justBefore = await getMe();
  vi.setSystemTime(new Date("2026-01-08T00:00:00.001Z"));
  const justAfter = await getMe();

  expect(midway.status).toBe(200);
  expect(justBefore.status).toBe(200);
  expect(justAfter.status).toBe(401);
  expect(justAfter.body).toEqual(unauthenticated);
});

test("deleting an Employee ends all their Sessions even without a cascade", async () => {
  const { app, db } = setUp();
  const first = await register(app);
  const bob = await register(app, "bob@example.com");
  // A second Session of the same Employee, on another device.
  const second = "session=second-device";
  db.insert(sessions)
    .values({
      tokenHash: createHash("sha256").update("second-device").digest("hex"),
      employeeId: 1,
      expiresAt: new Date(Date.now() + 60_000),
    })
    .run();
  const statuses = async () => {
    const responses = [];
    for (const cookie of [first, second, bob]) {
      responses.push(await request(app).get("/me").set("Cookie", cookie));
    }
    return responses.map(({ status }) => status);
  };
  const before = await statuses();

  // An external SQLite tool may have foreign keys off.
  db.$client.pragma("foreign_keys = OFF");
  db.delete(employees).where(eq(employees.id, 1)).run();
  const after = await statuses();

  expect(db.select().from(sessions).all()).toHaveLength(3);
  expect(before).toEqual([200, 200, 200]);
  expect(after).toEqual([401, 401, 200]);
});

test("creating a Session deletes the expired Sessions and keeps the valid ones", async () => {
  vi.useFakeTimers({
    toFake: ["Date"],
    now: new Date("2026-01-01T00:00:00.000Z"),
  });
  const { app, db } = setUp();
  await register(app, "ann@example.com");
  await register(app, "bob@example.com");
  vi.setSystemTime(new Date("2026-01-05T00:00:00.000Z"));
  await register(app, "cat@example.com");

  vi.setSystemTime(new Date("2026-01-08T00:00:00.001Z"));
  await register(app, "dan@example.com");

  const remaining = db.select().from(sessions).all();
  expect(remaining.map(({ employeeId }) => employeeId).sort()).toEqual([3, 4]);
});

test("POST /login returns the Employee and starts a Session", async () => {
  const { app } = setUp();
  await register(app);

  const response = await request(app).post("/login").send(credentials);
  const me = await request(app)
    .get("/me")
    .set("Cookie", `session=${sessionToken(response)}`);

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ id: 1, email: "ann@example.com" });
  expect(me.status).toBe(200);
  expect(me.body).toEqual({ id: 1, email: "ann@example.com" });
});

test("login sets a session cookie with the same attributes as registration", async () => {
  vi.useFakeTimers({
    toFake: ["Date"],
    now: new Date("2026-01-01T00:00:00.000Z"),
  });
  const { app } = setUp();
  await register(app);

  const response = await request(app).post("/login").send(credentials);

  const cookies = response.get("Set-Cookie") ?? [];
  expect(cookies).toHaveLength(1);
  const [value, ...attributes] = cookies[0].split("; ");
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

test("login accepts the email in any letter case and with surrounding spaces", async () => {
  const { app } = setUp();
  await register(app);

  const response = await request(app)
    .post("/login")
    .send({ ...credentials, email: "  ANN@Example.com " });

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ id: 1, email: "ann@example.com" });
});

test("an unknown email and a wrong password get identical responses", async () => {
  const { app } = setUp();
  await register(app);

  const unknownEmail = await request(app)
    .post("/login")
    .send({ ...credentials, email: "bob@example.com" });
  const wrongPassword = await request(app)
    .post("/login")
    .send({ ...credentials, password: "wrong horse battery" });

  expect(unknownEmail.status).toBe(401);
  expect(unknownEmail.body).toEqual({
    error: { code: "INVALID_CREDENTIALS", message: expect.any(String) },
  });
  expect(unknownEmail.get("Set-Cookie")).toBeUndefined();
  expect(wrongPassword.status).toBe(401);
  expect(wrongPassword.text).toBe(unknownEmail.text);
  const { date: _date, ...unknownEmailHeaders } = unknownEmail.headers;
  const { date: _otherDate, ...wrongPasswordHeaders } = wrongPassword.headers;
  expect(wrongPasswordHeaders).toEqual(unknownEmailHeaders);
});

test.each([
  ["is empty", ""],
  ["has 11 characters", "a".repeat(11)],
  ["has 129 characters", "a".repeat(129)],
  ["has an extra outer space", `${credentials.password} `],
])(
  "login with a password that %s is an invalid credential",
  async (_description, password) => {
    const { app } = setUp();
    await register(app);

    const response = await request(app)
      .post("/login")
      .send({ ...credentials, password });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: { code: "INVALID_CREDENTIALS", message: expect.any(String) },
    });
  },
);

test.each([
  ["no email", JSON.stringify({ password: credentials.password })],
  ["no password", JSON.stringify({ email: credentials.email })],
  [
    "an email that is not a string",
    JSON.stringify({ ...credentials, email: 42 }),
  ],
  [
    "a password that is not a string",
    JSON.stringify({ ...credentials, password: 123456789012 }),
  ],
  ["malformed JSON", '{"email": "ann@example.com", "password": '],
  ["no body", undefined],
])("login with %s is a validation error", async (_description, body) => {
  const { app } = setUp();
  await register(app);

  const response = await request(app).post("/login").type("json").send(body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: "VALIDATION_ERROR", message: expect.any(String) },
  });
});

test("an Employee can have several valid Sessions at once", async () => {
  const { app } = setUp();
  const first = await register(app);
  const second = await logIn(app);

  const responses = [
    await request(app).get("/me").set("Cookie", first),
    await request(app).get("/me").set("Cookie", second),
  ];

  expect(second).not.toBe(first);
  expect(responses.map(({ status }) => status)).toEqual([200, 200]);
});

test.each([
  ["login", "/login", credentials],
  ["registration", "/register", { ...credentials, email: "bob@example.com" }],
])(
  "a successful %s replaces only the Session of the same browser",
  async (_description, path, body) => {
    const { app } = setUp();
    const otherDevice = await register(app);
    const previous = await logIn(app);

    const response = await request(app)
      .post(path)
      .set("Cookie", previous)
      .send(body);
    const current = `session=${sessionToken(response)}`;
    const responses = [
      await request(app).get("/me").set("Cookie", previous),
      await request(app).get("/me").set("Cookie", current),
      await request(app).get("/me").set("Cookie", otherDevice),
    ];

    expect(responses.map(({ status }) => status)).toEqual([401, 200, 200]);
  },
);

test.each([
  [
    "login with a wrong password",
    "/login",
    { ...credentials, password: "wrong horse battery" },
    401,
  ],
  ["login without a password", "/login", { email: credentials.email }, 400],
  ["registration with a taken email", "/register", credentials, 409],
  [
    "registration with a short password",
    "/register",
    { email: "bob@example.com", password: "short" },
    400,
  ],
])(
  "a failed %s keeps the current Session",
  async (_description, path, body, status) => {
    const { app } = setUp();
    const cookie = await register(app);

    const response = await request(app)
      .post(path)
      .set("Cookie", cookie)
      .send(body);
    const me = await request(app).get("/me").set("Cookie", cookie);

    expect(response.status).toBe(status);
    expect(response.get("Set-Cookie")).toBeUndefined();
    expect(me.status).toBe(200);
  },
);

test("POST /logout ends only the current Session", async () => {
  const { app, db } = setUp();
  const otherDevice = await register(app);
  const current = await logIn(app);

  const response = await request(app).post("/logout").set("Cookie", current);
  const remaining = db.select().from(sessions).all();
  const statuses = [];
  for (const cookie of [current, otherDevice]) {
    const me = await request(app).get("/me").set("Cookie", cookie);
    statuses.push(me.status);
  }

  expect(response.status).toBe(204);
  expect(response.text).toBe("");
  expect(remaining).toHaveLength(1);
  expect(statuses).toEqual([401, 200]);
});

test.each([
  [true, ["HttpOnly", "Path=/", "SameSite=Lax", "Secure"]],
  [false, ["HttpOnly", "Path=/", "SameSite=Lax"]],
])(
  "logout clears the cookie with its attributes when Secure is %s",
  async (cookieSecure, expected) => {
    const { app } = setUp({ cookieSecure });
    const cookie = await register(app);

    const response = await request(app).post("/logout").set("Cookie", cookie);

    const cookies = response.get("Set-Cookie") ?? [];
    expect(cookies).toHaveLength(1);
    const [value, ...attributes] = cookies[0].split("; ");
    expect(value).toBe("session=");
    expect(attributes.sort()).toEqual([
      "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
      ...expected,
    ]);
  },
);

test.each([
  ["no cookie", undefined],
  ["an unknown Session", "session=unknown"],
])("logout with %s is unauthenticated", async (_description, cookie) => {
  const { app } = setUp();

  const response = await request(app)
    .post("/logout")
    .set(cookie === undefined ? {} : { Cookie: cookie });

  expect(response.status).toBe(401);
  expect(response.body).toEqual(unauthenticated);
});
