import type { Express } from "express";
import request from "supertest";
import { afterEach, expect, test, vi } from "vitest";
import { movements } from "./schema.ts";
import {
  createProduct,
  hammer,
  register,
  setUpWithSession,
  unauthenticated,
  validationError,
} from "./test-helpers.ts";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function setUpWithProduct() {
  const { app, db, cookie } = await setUpWithSession();
  await createProduct(app, cookie, hammer);

  return { app, db, cookie };
}

function recordReceipt(
  app: Express,
  cookie: string,
  body?: object,
  { key = "key-1", productId = "1" } = {},
) {
  return request(app)
    .post(`/products/${productId}/receipts`)
    .set("Cookie", cookie)
    .set("Idempotency-Key", key)
    .send(body);
}

function recordWithdrawal(
  app: Express,
  cookie: string,
  body?: object,
  { key = "key-2", productId = "1" } = {},
) {
  return request(app)
    .post(`/products/${productId}/withdrawals`)
    .set("Cookie", cookie)
    .set("Idempotency-Key", key)
    .send(body);
}

/** The Product has a Stock of 5 from a Receipt recorded with the key "key-1". */
async function setUpWithStock() {
  const { app, db, cookie } = await setUpWithProduct();
  await recordReceipt(app, cookie, { quantity: 5 });

  return { app, db, cookie };
}

async function stockOf(app: Express, cookie: string, productId = 1) {
  const one = await request(app)
    .get(`/products/${productId}`)
    .set("Cookie", cookie);
  const all = await request(app).get("/products").set("Cookie", cookie);
  const listed = all.body.products.find(
    ({ id }: { id: number }) => id === productId,
  );
  expect(listed).toEqual(one.body);

  return one.body.stock;
}

test("POST /products/:id/receipts returns the Movement and the Stock grows", async () => {
  const { app, cookie } = await setUpWithProduct();
  vi.useFakeTimers({
    toFake: ["Date"],
    now: new Date("2026-12-24T10:00:00.000Z"),
  });

  const response = await recordReceipt(app, cookie, {
    quantity: 5,
    note: "  Перша поставка ",
  });

  expect(response.status).toBe(201);
  expect(response.body).toEqual({
    id: 1,
    productId: 1,
    type: "receipt",
    quantity: 5,
    note: "Перша поставка",
    recordedAt: "2026-12-24T10:00:00.000Z",
    recordedBy: { id: 1, email: "ann@example.com" },
  });
  expect(await stockOf(app, cookie)).toBe(5);
});

test("an author, a time and a type sent by the client are ignored", async () => {
  const { app, cookie } = await setUpWithProduct();
  vi.useFakeTimers({
    toFake: ["Date"],
    now: new Date("2026-12-24T10:00:00.000Z"),
  });

  const response = await recordReceipt(app, cookie, {
    quantity: 5,
    type: "withdrawal",
    employeeId: 2,
    recordedAt: "2020-01-01T00:00:00.000Z",
    recordedBy: { id: 2, email: "bob@example.com" },
  });

  expect(response.status).toBe(201);
  expect(response.body).toMatchObject({
    type: "receipt",
    recordedAt: "2026-12-24T10:00:00.000Z",
    recordedBy: { id: 1, email: "ann@example.com" },
  });
});

test.each([
  ["a quantity of 1", { quantity: 1 }],
  ["a quantity of 1,000,000", { quantity: 1_000_000 }],
  ["a note of 500 characters", { quantity: 1, note: "a".repeat(500) }],
  [
    "a note of 500 characters without spaces",
    { quantity: 1, note: ` ${"a".repeat(500)} ` },
  ],
  [
    "a note of 500 characters outside the basic plane",
    { quantity: 1, note: "🔨".repeat(500) },
  ],
])("a Receipt with %s is accepted", async (_description, body) => {
  const { app, cookie } = await setUpWithProduct();

  const response = await recordReceipt(app, cookie, body);

  expect(response.status).toBe(201);
  expect(await stockOf(app, cookie)).toBe(body.quantity);
});

test.each([
  ["missing", undefined],
  ["null", null],
  ["blank", "  "],
])("a %s note is returned as null", async (_description, note) => {
  const { app, cookie } = await setUpWithProduct();

  const response = await recordReceipt(app, cookie, { quantity: 5, note });

  expect(response.status).toBe(201);
  expect(response.body.note).toBeNull();
});

test.each([
  ["no quantity", {}],
  ["a null quantity", { quantity: null }],
  ["a quantity of 0", { quantity: 0 }],
  ["a negative quantity", { quantity: -1 }],
  ["a quantity of 1,000,001", { quantity: 1_000_001 }],
  ["a fractional quantity", { quantity: 1.5 }],
  ["a quantity in a string", { quantity: "5" }],
  ["a note of 501 characters", { quantity: 5, note: "a".repeat(501) }],
  ["a note that is not a string", { quantity: 5, note: 42 }],
  ["an array instead of an object", [{ quantity: 5 }]],
  ["no body", undefined],
])("a Receipt with %s is rejected", async (_description, body) => {
  const { app, db, cookie } = await setUpWithProduct();

  const response = await recordReceipt(app, cookie, body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual(validationError);
  expect(await stockOf(app, cookie)).toBe(0);
  expect(db.select().from(movements).all()).toEqual([]);
});

test.each([
  ["1 character", "a"],
  ["255 characters", "a".repeat(255)],
])("an idempotency key of %s is accepted", async (_description, key) => {
  const { app, cookie } = await setUpWithProduct();

  const response = await recordReceipt(app, cookie, { quantity: 5 }, { key });

  expect(response.status).toBe(201);
});

test.each([
  ["blank", "  "],
  ["too long", "a".repeat(256)],
])("a %s idempotency key is rejected", async (_description, key) => {
  const { app, db, cookie } = await setUpWithProduct();

  const response = await recordReceipt(app, cookie, { quantity: 5 }, { key });

  expect(response.status).toBe(400);
  expect(response.body).toEqual(validationError);
  expect(await stockOf(app, cookie)).toBe(0);
  expect(db.select().from(movements).all()).toEqual([]);
});

test("a missing idempotency key is rejected", async () => {
  const { app, db, cookie } = await setUpWithProduct();

  const response = await request(app)
    .post("/products/1/receipts")
    .set("Cookie", cookie)
    .send({ quantity: 5 });

  expect(response.status).toBe(400);
  expect(response.body).toEqual(validationError);
  expect(await stockOf(app, cookie)).toBe(0);
  expect(db.select().from(movements).all()).toEqual([]);
});

test.each([["2"], ["0"], ["abc"], ["%ZZ"]])(
  "a Receipt of the unknown Product %s is not found",
  async (productId) => {
    const { app, db, cookie } = await setUpWithProduct();

    const response = await recordReceipt(
      app,
      cookie,
      { quantity: 5 },
      { productId },
    );

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: "PRODUCT_NOT_FOUND", message: expect.any(String) },
    });
    expect(await stockOf(app, cookie)).toBe(0);
    expect(db.select().from(movements).all()).toEqual([]);
  },
);

test.each([[""], ["session=unknown"]])(
  "a Receipt with the Cookie header '%s' is unauthenticated",
  async (invalidCookie) => {
    const { app, db, cookie } = await setUpWithProduct();

    const response = await recordReceipt(app, invalidCookie, { quantity: 5 });

    expect(response.status).toBe(401);
    expect(response.body).toEqual(unauthenticated);
    expect(await stockOf(app, cookie)).toBe(0);
    expect(db.select().from(movements).all()).toEqual([]);
  },
);

test("a Receipt sent again with the same key and data is recorded once", async () => {
  const { app, db, cookie } = await setUpWithProduct();
  const first = await recordReceipt(app, cookie, { quantity: 5, note: "a" });

  const second = await recordReceipt(
    app,
    cookie,
    { quantity: 5, note: " a " },
    { key: " key-1 " },
  );

  expect(first.status).toBe(201);
  expect(second.status).toBe(201);
  expect(second.body).toEqual(first.body);
  expect(await stockOf(app, cookie)).toBe(5);
  expect(db.select().from(movements).all()).toHaveLength(1);
});

test.each([
  ["Product", { quantity: 5, note: "a" }, "2"],
  ["unknown Product", { quantity: 5, note: "a" }, "3"],
  ["quantity", { quantity: 6, note: "a" }, "1"],
  ["note", { quantity: 5, note: "b" }, "1"],
  ["missing note", { quantity: 5 }, "1"],
])(
  "a key used again with a different %s is a conflict",
  async (_description, body, productId) => {
    const { app, db, cookie } = await setUpWithProduct();
    await createProduct(app, cookie, { ...hammer, sku: "HAM-2" });
    await recordReceipt(app, cookie, { quantity: 5, note: "a" });

    const response = await recordReceipt(app, cookie, body, { productId });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: "IDEMPOTENCY_KEY_REUSED", message: expect.any(String) },
    });
    expect(await stockOf(app, cookie, 1)).toBe(5);
    expect(await stockOf(app, cookie, 2)).toBe(0);
    expect(db.select().from(movements).all()).toHaveLength(1);
  },
);

test("two Employees can use the same key independently", async () => {
  const { app, cookie } = await setUpWithProduct();
  const otherCookie = await register(app, "bob@example.com");

  const first = await recordReceipt(app, cookie, { quantity: 5 });
  const second = await recordReceipt(app, otherCookie, { quantity: 7 });

  expect(first.body).toMatchObject({
    id: 1,
    recordedBy: { id: 1, email: "ann@example.com" },
  });
  expect(second.status).toBe(201);
  expect(second.body).toMatchObject({
    id: 2,
    recordedBy: { id: 2, email: "bob@example.com" },
  });
  expect(await stockOf(app, cookie)).toBe(12);
});

test.each([
  ["an invalid quantity", { quantity: 0 }, "1"],
  ["an unknown Product", { quantity: 5 }, "2"],
])(
  "a request rejected for %s does not use up its key",
  async (_description, body, productId) => {
    const { app, cookie } = await setUpWithProduct();
    const rejected = await recordReceipt(app, cookie, body, { productId });

    const response = await recordReceipt(app, cookie, { quantity: 5 });

    expect(rejected.status).toBeGreaterThanOrEqual(400);
    expect(response.status).toBe(201);
    expect(await stockOf(app, cookie)).toBe(5);
  },
);

test("identical Receipts with different keys are both recorded, and the stored Stock equals their sum", async () => {
  const { app, db, cookie } = await setUpWithProduct();

  await recordReceipt(app, cookie, { quantity: 5 }, { key: "key-1" });
  await recordReceipt(app, cookie, { quantity: 5 }, { key: "key-2" });

  expect(await stockOf(app, cookie)).toBe(10);
  const recorded = db.select().from(movements).all();
  expect(recorded.map(({ quantity }) => quantity)).toEqual([5, 5]);
});

test("the Stock does not change when the Movement cannot be written", async () => {
  const { app, db, cookie } = await setUpWithProduct();
  vi.spyOn(console, "error").mockImplementation(() => {});
  db.$client.exec(
    `CREATE TRIGGER reject_movement BEFORE INSERT ON movements
     BEGIN SELECT RAISE(ABORT, 'rejected'); END`,
  );

  const response = await recordReceipt(app, cookie, { quantity: 5 });

  expect(response.status).toBe(500);
  expect(await stockOf(app, cookie)).toBe(0);
});

test.each(["products", "employees"])(
  "the database does not allow deleting from %s a row that has Movements",
  async (table) => {
    const { app, db, cookie } = await setUpWithProduct();
    const deleteAll = () => db.$client.exec(`DELETE FROM ${table}`);
    await recordReceipt(app, cookie, { quantity: 5 });

    expect(deleteAll).toThrow("FOREIGN KEY constraint failed");
    db.delete(movements).run();
    expect(deleteAll).not.toThrow();
  },
);

test.each([
  ["a quantity of zero", "movements_quantity_positive", "'receipt', 0"],
  ["an unknown type", "movements_type_known", "'transfer', 1"],
])(
  "the database itself rejects %s",
  async (_description, constraint, values) => {
    const { db } = await setUpWithProduct();
    const insert = (typeAndQuantity: string) =>
      db.$client.exec(
        `INSERT INTO movements
           (product_id, employee_id, idempotency_key, recorded_at, type, quantity)
         VALUES (1, 1, 'key-1', 0, ${typeAndQuantity})`,
      );

    expect(() => insert(values)).toThrow(constraint);
    expect(() => insert("'receipt', 1")).not.toThrow();
  },
);

test("POST /products/:id/withdrawals returns the Movement and the Stock falls", async () => {
  const { app, cookie } = await setUpWithStock();
  const otherCookie = await register(app, "bob@example.com");
  vi.useFakeTimers({
    toFake: ["Date"],
    now: new Date("2026-12-24T10:00:00.000Z"),
  });

  const response = await recordWithdrawal(app, otherCookie, {
    quantity: 2,
    note: "  Пошкоджено ",
  });

  expect(response.status).toBe(201);
  expect(response.body).toEqual({
    id: 2,
    productId: 1,
    type: "withdrawal",
    quantity: 2,
    note: "Пошкоджено",
    recordedAt: "2026-12-24T10:00:00.000Z",
    recordedBy: { id: 2, email: "bob@example.com" },
  });
  expect(await stockOf(app, cookie)).toBe(3);
});

test("a Withdrawal of the whole Stock leaves zero", async () => {
  const { app, cookie } = await setUpWithStock();

  const response = await recordWithdrawal(app, cookie, { quantity: 5 });

  expect(response.status).toBe(201);
  expect(await stockOf(app, cookie)).toBe(0);
});

test("a Withdrawal larger than the Stock is rejected with the available quantity", async () => {
  const { app, db, cookie } = await setUpWithStock();

  const response = await recordWithdrawal(app, cookie, { quantity: 6 });

  expect(response.status).toBe(409);
  expect(response.body).toEqual({
    error: {
      code: "INSUFFICIENT_STOCK",
      message: expect.stringMatching(/\b5\b/),
    },
  });
  expect(await stockOf(app, cookie)).toBe(5);
  expect(db.select().from(movements).all()).toHaveLength(1);
});

test("of simultaneous Withdrawals only those that fit in the Stock succeed", async () => {
  const { app, db, cookie } = await setUpWithStock();

  const responses = await Promise.all(
    ["a", "b", "c", "d"].map((key) =>
      recordWithdrawal(app, cookie, { quantity: 2 }, { key }),
    ),
  );

  const statuses = responses.map(({ status }) => status);
  expect(statuses.sort()).toEqual([201, 201, 409, 409]);
  expect(await stockOf(app, cookie)).toBe(1);
  expect(db.select().from(movements).all()).toHaveLength(3);
});

test("a repeated Withdrawal that emptied the Stock returns the original Movement", async () => {
  const { app, db, cookie } = await setUpWithStock();
  const first = await recordWithdrawal(app, cookie, { quantity: 5 });

  const second = await recordWithdrawal(app, cookie, { quantity: 5 });

  expect(first.status).toBe(201);
  expect(second.status).toBe(201);
  expect(second.body).toEqual(first.body);
  expect(await stockOf(app, cookie)).toBe(0);
  expect(db.select().from(movements).all()).toHaveLength(2);
});

test("a key used for a Receipt is a conflict in a Withdrawal of the same quantity", async () => {
  const { app, db, cookie } = await setUpWithStock();

  const response = await recordWithdrawal(
    app,
    cookie,
    { quantity: 5 },
    { key: "key-1" },
  );

  expect(response.status).toBe(409);
  expect(response.body).toEqual({
    error: { code: "IDEMPOTENCY_KEY_REUSED", message: expect.any(String) },
  });
  expect(await stockOf(app, cookie)).toBe(5);
  expect(db.select().from(movements).all()).toHaveLength(1);
});

test("a Withdrawal rejected for insufficient Stock succeeds with the same key after a Receipt", async () => {
  const { app, cookie } = await setUpWithStock();
  const rejected = await recordWithdrawal(app, cookie, { quantity: 6 });
  await recordReceipt(app, cookie, { quantity: 1 }, { key: "key-3" });

  const response = await recordWithdrawal(app, cookie, { quantity: 6 });

  expect(rejected.status).toBe(409);
  expect(response.status).toBe(201);
  expect(await stockOf(app, cookie)).toBe(0);
});

test("the stored Stock equals the Receipts minus the Withdrawals", async () => {
  const { app, db, cookie } = await setUpWithStock();
  await recordWithdrawal(app, cookie, { quantity: 3 }, { key: "a" });
  await recordWithdrawal(app, cookie, { quantity: 9 }, { key: "b" });
  await recordReceipt(app, cookie, { quantity: 10 }, { key: "c" });
  await recordWithdrawal(app, cookie, { quantity: 4 }, { key: "d" });

  expect(await stockOf(app, cookie)).toBe(8);
  const recorded = db.select().from(movements).all();
  expect(recorded.map(({ type, quantity }) => [type, quantity])).toEqual([
    ["receipt", 5],
    ["withdrawal", 3],
    ["receipt", 10],
    ["withdrawal", 4],
  ]);
});

test.each([
  ["a quantity of 0", { quantity: 0 }],
  ["a negative quantity", { quantity: -1 }],
  ["a quantity of 1,000,001", { quantity: 1_000_001 }],
  ["a quantity in a string", { quantity: "1" }],
  ["a note of 501 characters", { quantity: 1, note: "a".repeat(501) }],
  ["no body", undefined],
])("a Withdrawal with %s is rejected", async (_description, body) => {
  const { app, db, cookie } = await setUpWithStock();

  const response = await recordWithdrawal(app, cookie, body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual(validationError);
  expect(await stockOf(app, cookie)).toBe(5);
  expect(db.select().from(movements).all()).toHaveLength(1);
});

test("a Withdrawal without an idempotency key is rejected", async () => {
  const { app, db, cookie } = await setUpWithStock();

  const response = await request(app)
    .post("/products/1/withdrawals")
    .set("Cookie", cookie)
    .send({ quantity: 1 });

  expect(response.status).toBe(400);
  expect(response.body).toEqual(validationError);
  expect(await stockOf(app, cookie)).toBe(5);
  expect(db.select().from(movements).all()).toHaveLength(1);
});

test.each([["2"], ["0"], ["abc"], ["%ZZ"]])(
  "a Withdrawal of the unknown Product %s is not found",
  async (productId) => {
    const { app, db, cookie } = await setUpWithStock();

    const response = await recordWithdrawal(
      app,
      cookie,
      { quantity: 1 },
      { productId },
    );

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: "PRODUCT_NOT_FOUND", message: expect.any(String) },
    });
    expect(await stockOf(app, cookie)).toBe(5);
    expect(db.select().from(movements).all()).toHaveLength(1);
  },
);

test.each([[""], ["session=unknown"]])(
  "a Withdrawal with the Cookie header '%s' is unauthenticated",
  async (invalidCookie) => {
    const { app, db, cookie } = await setUpWithStock();

    const response = await recordWithdrawal(app, invalidCookie, {
      quantity: 1,
    });

    expect(response.status).toBe(401);
    expect(response.body).toEqual(unauthenticated);
    expect(await stockOf(app, cookie)).toBe(5);
    expect(db.select().from(movements).all()).toHaveLength(1);
  },
);
