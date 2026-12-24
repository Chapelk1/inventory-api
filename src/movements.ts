import { and, eq } from "drizzle-orm";
import type { RequestHandler } from "express";
import { ApiError, validationError } from "./api-error.ts";
import type { Database } from "./db.ts";
import { parseProductId, productNotFound } from "./products.ts";
import { type MOVEMENT_TYPES, movements, products } from "./schema.ts";

type MovementType = (typeof MOVEMENT_TYPES)[number];

const MAX_QUANTITY = 1_000_000;
const MAX_NOTE_LENGTH = 500;
const MAX_IDEMPOTENCY_KEY_LENGTH = 255;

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

    res.status(201).json({
      id: movement.id,
      productId: movement.productId,
      type: movement.type,
      quantity: movement.quantity,
      note: movement.note,
      recordedAt: movement.recordedAt,
      recordedBy: { id: employeeId, email },
    });
  };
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
