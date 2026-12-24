import SqliteClient from "better-sqlite3";
import { asc, eq } from "drizzle-orm";
import type { ErrorRequestHandler, RequestHandler } from "express";
import { ApiError, validationError } from "./api-error.ts";
import type { Database } from "./db.ts";
import { movements, products, UNITS } from "./schema.ts";

const MAX_NAME_LENGTH = 200;
const MAX_SKU_LENGTH = 64;

// SQLite compares Cyrillic text by code point, so names are compared here.
// "accent" ignores letter case but keeps different letters apart.
const nameOrder = new Intl.Collator("uk", { sensitivity: "accent" });

/** The fields of a Product that the API returns. */
const productFields = {
  id: products.id,
  name: products.name,
  sku: products.sku,
  unit: products.unit,
  stock: products.stock,
};

export function createCreateProductHandler(db: Database): RequestHandler {
  return (req, res) => {
    // The unique constraint decides whether the SKU is taken.
    const product = db
      .insert(products)
      .values({ ...parseProduct(req.body), createdAt: new Date() })
      .onConflictDoNothing({ target: products.sku })
      .returning(productFields)
      .get();
    if (!product) {
      throw skuTaken();
    }

    res.status(201).json(product);
  };
}

export function createListProductsHandler(db: Database): RequestHandler {
  return (_req, res) => {
    const list = db
      .select(productFields)
      .from(products)
      .orderBy(asc(products.id))
      .all();
    // The sort is stable, so Products with equal names stay in order of id.
    list.sort((a, b) => nameOrder.compare(a.name, b.name));

    res.json({ products: list });
  };
}

export function createGetProductHandler(
  db: Database,
): RequestHandler<{ id: string }> {
  return (req, res) => {
    const product = db
      .select(productFields)
      .from(products)
      .where(eq(products.id, parseProductId(req.params.id)))
      .get();
    if (!product) {
      throw productNotFound();
    }

    res.json(product);
  };
}

export function createEditProductHandler(
  db: Database,
): RequestHandler<{ id: string }> {
  return (req, res) => {
    const id = parseProductId(req.params.id);
    const changes = parseProductChanges(req.body);

    const product = db.transaction((tx) => {
      // The transaction is synchronous, so no other request can record the
      // first Movement between this check and the update.
      const current = tx
        .select({ unit: products.unit })
        .from(products)
        .where(eq(products.id, id))
        .get();
      if (!current) {
        throw productNotFound();
      }
      if (changes.unit !== undefined && changes.unit !== current.unit) {
        const movement = tx
          .select({ id: movements.id })
          .from(movements)
          .where(eq(movements.productId, id))
          .limit(1)
          .get();
        if (movement) {
          throw new ApiError(
            409,
            "UNIT_LOCKED",
            "The unit cannot change after the first movement",
          );
        }
      }

      try {
        return tx
          .update(products)
          .set(changes)
          .where(eq(products.id, id))
          .returning(productFields)
          .get();
      } catch (error) {
        // The SKU is the only unique field that an edit can change.
        if (
          error instanceof SqliteClient.SqliteError &&
          error.code === "SQLITE_CONSTRAINT_UNIQUE"
        ) {
          throw skuTaken();
        }
        throw error;
      }
    });

    res.json(product);
  };
}

/** Reports a path that Express cannot decode, such as /products/%ZZ, as an unknown Product. */
export const undecodableProductIdHandler: ErrorRequestHandler = (
  error,
  _req,
  _res,
  next,
) => {
  next(error instanceof URIError ? productNotFound() : error);
};

export function parseProductId(value: string): number {
  const id = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(id) || id < 1) {
    throw productNotFound();
  }

  return id;
}

export function productNotFound(): ApiError {
  return new ApiError(404, "PRODUCT_NOT_FOUND", "Product not found");
}

function skuTaken(): ApiError {
  return new ApiError(409, "SKU_TAKEN", "Another product has this SKU");
}

function parseProduct(body: unknown) {
  // The body is undefined when the request has none or it is not JSON.
  const { name, sku, unit } = (body ?? {}) as Record<string, unknown>;

  return {
    name: parseName(name),
    sku: parseSku(sku),
    unit: parseUnit(unit),
  };
}

/** Reads the fields to change. A field that is not sent is undefined. */
function parseProductChanges(body: unknown) {
  // The body is undefined when the request has none or it is not JSON.
  const { name, sku, unit } = (body ?? {}) as Record<string, unknown>;
  if (name === undefined && sku === undefined && unit === undefined) {
    throw validationError("At least one of name, sku and unit is required");
  }

  return {
    name: name === undefined ? undefined : parseName(name),
    sku: sku === undefined ? undefined : parseSku(sku),
    unit: unit === undefined ? undefined : parseUnit(unit),
  };
}

function parseName(value: unknown): string {
  return parseText("name", value, MAX_NAME_LENGTH);
}

function parseSku(value: unknown): string {
  // SQLite upper-cases only ASCII letters, so it is done here.
  return parseText("sku", value, MAX_SKU_LENGTH).toUpperCase();
}

function parseText(field: string, value: unknown, maxLength: number): string {
  const text = typeof value === "string" ? value.trim() : "";
  // Count code points, so that an emoji is one character and not two.
  const length = [...text].length;
  if (length < 1 || length > maxLength) {
    throw validationError(
      `${field} is required and must be a string of 1 to ${maxLength} characters`,
    );
  }

  return text;
}

function parseUnit(value: unknown): (typeof UNITS)[number] {
  const unit = UNITS.find((known) => known === value);
  if (!unit) {
    throw validationError(
      `unit is required and must be one of ${UNITS.join(", ")}`,
    );
  }

  return unit;
}
