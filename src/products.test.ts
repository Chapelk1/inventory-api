import type { Express } from "express";
import request from "supertest";
import { expect, test } from "vitest";
import { products } from "./schema.ts";
import { register, setUp, unauthenticated } from "./test-helpers.ts";

const hammer = { name: "Молоток", sku: "HAM-1", unit: "pcs" };

const validationError = {
  error: { code: "VALIDATION_ERROR", message: expect.any(String) },
};

async function setUpWithSession() {
  const { app, db } = setUp();

  return { app, db, cookie: await register(app) };
}

function createProduct(app: Express, cookie: string, body?: object) {
  return request(app).post("/products").set("Cookie", cookie).send(body);
}

test("POST /products returns the new Product with a Stock of zero", async () => {
  const { app, cookie } = await setUpWithSession();

  const response = await createProduct(app, cookie, hammer);

  expect(response.status).toBe(201);
  expect(response.body).toEqual({
    id: 1,
    name: "Молоток",
    sku: "HAM-1",
    unit: "pcs",
    stock: 0,
  });
});

test("a Stock sent by the client is ignored", async () => {
  const { app, cookie } = await setUpWithSession();

  const response = await createProduct(app, cookie, { ...hammer, stock: 5 });

  expect(response.status).toBe(201);
  expect(response.body.stock).toBe(0);
});

test("the name and SKU are trimmed and the SKU is upper-cased", async () => {
  const { app, cookie } = await setUpWithSession();

  const response = await createProduct(app, cookie, {
    name: "  Молоток ",
    sku: " ключ-ґї-ab1 ",
    unit: "pcs",
  });

  expect(response.status).toBe(201);
  expect(response.body.name).toBe("Молоток");
  expect(response.body.sku).toBe("КЛЮЧ-ҐЇ-AB1");
});

test.each([
  ["a name of 1 character", { name: "Б" }],
  ["a name of 200 characters", { name: "Б".repeat(200) }],
  ["a name of 200 characters without spaces", { name: ` ${"a".repeat(200)} ` }],
  [
    "a name of 200 characters outside the basic plane",
    { name: "🔨".repeat(200) },
  ],
  ["a SKU of 1 character", { sku: "A" }],
  ["a SKU of 64 characters", { sku: "A".repeat(64) }],
  ["a SKU of 64 characters without spaces", { sku: ` ${"A".repeat(64)} ` }],
  ["a SKU of 64 characters outside the basic plane", { sku: "🔨".repeat(64) }],
  ["the Unit pcs", { unit: "pcs" }],
  ["the Unit pack", { unit: "pack" }],
  ["the Unit box", { unit: "box" }],
  ["the Unit pair", { unit: "pair" }],
])("a Product with %s is accepted", async (_description, fields) => {
  const { app, cookie } = await setUpWithSession();

  const response = await createProduct(app, cookie, { ...hammer, ...fields });

  expect(response.status).toBe(201);
});

test.each([
  ["no name", { ...hammer, name: undefined }],
  ["a blank name", { ...hammer, name: "  " }],
  ["a name of 201 characters", { ...hammer, name: "a".repeat(201) }],
  ["a name that is not a string", { ...hammer, name: 42 }],
  ["no SKU", { ...hammer, sku: undefined }],
  ["a blank SKU", { ...hammer, sku: "  " }],
  ["a SKU of 65 characters", { ...hammer, sku: "A".repeat(65) }],
  ["a SKU that is not a string", { ...hammer, sku: 42 }],
  ["no Unit", { ...hammer, unit: undefined }],
  ["an unknown Unit", { ...hammer, unit: "kg" }],
  ["a Unit in another letter case", { ...hammer, unit: "PCS" }],
  ["a Unit that is not a string", { ...hammer, unit: ["pcs"] }],
  ["an array instead of an object", [hammer]],
  ["no body", undefined],
])("a Product with %s is rejected", async (_description, body) => {
  const { app, db, cookie } = await setUpWithSession();

  const response = await createProduct(app, cookie, body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual(validationError);
  expect(db.select().from(products).all()).toEqual([]);
});

test.each([
  ["the same letter case", "HAM-1", "HAM-1"],
  ["another letter case", "HAM-1", " ham-1 "],
  ["another Cyrillic letter case", "МОЛ-Ґ", "мол-ґ"],
])(
  "a SKU that is already taken in %s is a conflict",
  async (_description, taken, sku) => {
    const { app, db, cookie } = await setUpWithSession();
    await createProduct(app, cookie, { ...hammer, sku: taken });

    const response = await createProduct(app, cookie, {
      ...hammer,
      name: "Викрутка",
      sku,
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: "SKU_TAKEN", message: expect.any(String) },
    });
    expect(db.select().from(products).all()).toHaveLength(1);
  },
);

test("two Products may have the same name", async () => {
  const { app, cookie } = await setUpWithSession();
  await createProduct(app, cookie, hammer);

  const response = await createProduct(app, cookie, {
    ...hammer,
    sku: "HAM-2",
  });

  expect(response.status).toBe(201);
});

test.each([
  ["a negative Stock", "products_stock_not_negative", "'pcs', -1"],
  ["an unknown Unit", "products_unit_known", "'kg', 0"],
])("the database itself rejects %s", (_description, constraint, values) => {
  const { db } = setUp();
  const insert = (unitAndStock: string) =>
    db.$client.exec(
      `INSERT INTO products (name, sku, created_at, unit, stock)
       VALUES ('Молоток', 'HAM-1', 0, ${unitAndStock})`,
    );

  expect(() => insert(values)).toThrow(constraint);
  expect(() => insert("'pcs', 0")).not.toThrow();
});

test("GET /products returns an empty list when there are no Products", async () => {
  const { app, cookie } = await setUpWithSession();

  const response = await request(app).get("/products").set("Cookie", cookie);

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ products: [] });
});

test("GET /products returns every Product with its Stock", async () => {
  const { app, cookie } = await setUpWithSession();
  await createProduct(app, cookie, hammer);
  await createProduct(app, cookie, { name: "Цвяхи", sku: "n-1", unit: "box" });

  const response = await request(app).get("/products").set("Cookie", cookie);

  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    products: [
      { id: 1, name: "Молоток", sku: "HAM-1", unit: "pcs", stock: 0 },
      { id: 2, name: "Цвяхи", sku: "N-1", unit: "box", stock: 0 },
    ],
  });
});

test("the list is in Ukrainian alphabetical order without regard to letter case, then by id", async () => {
  const { app, cookie } = await setUpWithSession();
  const names = [
    "Яхта",
    "їжак",
    "Йод",
    "ґудзик",
    "молоток",
    "Дріт",
    "Єнот",
    "Молоток",
    "ігри",
    "екран",
    "Гак",
    "Игла",
    "молоток",
  ];
  for (const [index, name] of names.entries()) {
    await createProduct(app, cookie, { ...hammer, name, sku: `S-${index}` });
  }

  const response = await request(app).get("/products").set("Cookie", cookie);

  expect(
    response.body.products.map(({ id, name }: { id: number; name: string }) => [
      name,
      id,
    ]),
  ).toEqual([
    ["Гак", 11],
    ["ґудзик", 4],
    ["Дріт", 6],
    ["екран", 10],
    ["Єнот", 7],
    ["Игла", 12],
    ["ігри", 9],
    ["їжак", 2],
    ["Йод", 3],
    ["молоток", 5],
    ["Молоток", 8],
    ["молоток", 13],
    ["Яхта", 1],
  ]);
});

test("GET /products/:id returns one Product", async () => {
  const { app, cookie } = await setUpWithSession();
  await createProduct(app, cookie, hammer);
  await createProduct(app, cookie, { name: "Цвяхи", sku: "n-1", unit: "box" });

  const response = await request(app).get("/products/2").set("Cookie", cookie);

  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    id: 2,
    name: "Цвяхи",
    sku: "N-1",
    unit: "box",
    stock: 0,
  });
});

test.each([
  ["2"],
  ["0"],
  ["-1"],
  ["1.0"],
  ["1e0"],
  ["0x1"],
  ["%201"],
  ["abc"],
  ["9".repeat(400)],
  ["%ZZ"],
])("the Product id %s is not found", async (id) => {
  const { app, cookie } = await setUpWithSession();
  await createProduct(app, cookie, hammer);

  const response = await request(app)
    .get(`/products/${id}`)
    .set("Cookie", cookie);

  expect(response.status).toBe(404);
  expect(response.body).toEqual({
    error: { code: "PRODUCT_NOT_FOUND", message: expect.any(String) },
  });
});

test.each([
  ["post", "/products"],
  ["get", "/products"],
  ["get", "/products/1"],
] as const)(
  "%s %s without a valid Session is unauthenticated",
  async (method, path) => {
    const { app, cookie } = await setUpWithSession();
    await createProduct(app, cookie, hammer);

    const responses = [
      await request(app)[method](path),
      await request(app)[method](path).set("Cookie", "session=unknown"),
    ];

    for (const response of responses) {
      expect(response.status).toBe(401);
      expect(response.body).toEqual(unauthenticated);
    }
  },
);
