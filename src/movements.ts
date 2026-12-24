import { and, desc, eq, lt } from "drizzle-orm";
import type { RequestHandler } from "express";
import { ApiError, validationError } from "./api-error.ts";
import type { Database } from "./db.ts";
import { parseProductId, productNotFound } from "./products.ts";
import {
  employees,
  type MOVEMENT_TYPES,
  movements,
  products,
} from "./schema.ts";
import type { CurrentEmployee } from "./session.ts";

type MovementType = (typeof MOVEMENT_TYPES)[number];

const MAX_QUANTITY = 1_000_000;
const MAX_NOTE_LENGTH = 500;
const MAX_IDEMPOTENCY_KEY_LENGTH = 255;
const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;

export function createRecordMovementHandler(
  db: Database,
  type: MovementType,
): RequestHandler<{ id: string }> {
  return (req, res) => {
    const productId = parseProductId(req.params.id);
    const idempotencyKey = parseIdempotencyKey(req.get("Idempotency-Key"));
    const { quantity, note } = parseMovement(req.body);
    const { id: employeeId, email } = res.locals.employee;

    const movement = db.transaction((tx) => {
      // The transaction is synchronous, so no other request can use the key or
      // change the Stock between these checks and the writes.
      const recorded = tx
        .select()
        .from(movements)
        .where(
          and(
            eq(movements.employeeId, employeeId),
            eq(movements.idempotencyKey, idempotencyKey),
          ),
        )
        .get();
      if (recorded) {
        if (
          recorded.productId !== productId ||
          recorded.type !== type ||
          recorded.quantity !== quantity ||
          recorded.note !== note
        ) {
          throw new ApiError(
            409,
            "IDEMPOTENCY_KEY_REUSED",
            "This idempotency key was used for a different movement",
          );
        }

        return recorded;
      }

      const product = tx
        .select({ stock: products.stock })
        .from(products)
        .where(eq(products.id, productId))
        .get();
      if (!product) {
        throw productNotFound();
      }
      if (type === "withdrawal" && quantity > product.stock) {
        throw new ApiError(
          409,
          "INSUFFICIENT_STOCK",
          `The withdrawal is larger than the stock, available quantity: ${product.stock}`,
        );
      }

      const change = type === "receipt" ? quantity : -quantity;
      tx.update(products)
        .set({ stock: product.stock + change })
        .where(eq(products.id, productId))
        .run();

      return tx
        .insert(movements)
        .values({
          productId,
          employeeId,
          type,
          quantity,
          note,
          idempotencyKey,
          recordedAt: new Date(),
        })
        .returning()
        .get();
    });

    res
      .status(201)
      .json(toMovementResponse(movement, { id: employeeId, email }));
  };
}

export function createListMovementsHandler(
  db: Database,
): RequestHandler<{ id: string }> {
  return (req, res) => {
    const productId = parseProductId(req.params.id);
    const limit = parseLimit(req.query.limit);
    const before = parseBefore(req.query.before);

    const product = db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.id, productId))
      .get();
    if (!product) {
      throw productNotFound();
    }

    // One Movement more than the page shows whether there is a next page.
    const found = db
      .select({
        movement: movements,
        author: { id: employees.id, email: employees.email },
      })
      .from(movements)
      .innerJoin(employees, eq(employees.id, movements.employeeId))
      .where(
        and(
          eq(movements.productId, productId),
          before === undefined ? undefined : lt(movements.id, before),
        ),
      )
      .orderBy(desc(movements.id))
      .limit(limit + 1)
      .all();
    const page = found.slice(0, limit);

    res.json({
      movements: page.map(({ movement, author }) =>
        toMovementResponse(movement, author),
      ),
      nextBefore: found.length > limit ? page[limit - 1].movement.id : null,
    });
  };
}

/** Builds the Movement that the API returns. */
function toMovementResponse(
  movement: typeof movements.$inferSelect,
  author: CurrentEmployee,
) {
  return {
    id: movement.id,
    productId: movement.productId,
    type: movement.type,
    quantity: movement.quantity,
    note: movement.note,
    recordedAt: movement.recordedAt,
    recordedBy: { id: author.id, email: author.email },
  };
}

function parseLimit(value: unknown): number {
  if (value === undefined) {
    return DEFAULT_PAGE_SIZE;
  }

  const limit = parsePositiveInteger(value);
  if (limit === undefined || limit > MAX_PAGE_SIZE) {
    throw validationError(
      `limit must be an integer from 1 to ${MAX_PAGE_SIZE}`,
    );
  }

  return limit;
}

function parseBefore(value: unknown): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  const before = parsePositiveInteger(value);
  if (before === undefined) {
    throw validationError("before must be a positive integer");
  }

  return before;
}

/** Reads a query parameter. It is not a string when the query repeats it. */
function parsePositiveInteger(value: unknown): number | undefined {
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    return undefined;
  }

  return Number(value) || undefined;
}

function parseIdempotencyKey(header: string | undefined): string {
  const key = header?.trim() ?? "";
  const length = [...key].length;
  if (length < 1 || length > MAX_IDEMPOTENCY_KEY_LENGTH) {
    throw validationError(
      `The Idempotency-Key header is required and must have 1 to ${MAX_IDEMPOTENCY_KEY_LENGTH} characters`,
    );
  }

  return key;
}

function parseMovement(body: unknown) {
  // The body is undefined when the request has none or it is not JSON.
  const { quantity, note } = (body ?? {}) as Record<string, unknown>;

  return { quantity: parseQuantity(quantity), note: parseNote(note) };
}

function parseQuantity(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > MAX_QUANTITY
  ) {
    throw validationError(
      `quantity is required and must be an integer from 1 to ${MAX_QUANTITY}`,
    );
  }

  return value;
}

/** Returns null for a missing, null or blank note. */
function parseNote(value: unknown): string | null {
  const note = value ?? "";
  // Count code points, so that an emoji is one character and not two.
  if (typeof note !== "string" || [...note.trim()].length > MAX_NOTE_LENGTH) {
    throw validationError(
      `note must be a string of at most ${MAX_NOTE_LENGTH} characters`,
    );
  }

  return note.trim() || null;
}
