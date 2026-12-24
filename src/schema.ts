import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  unique,
} from "drizzle-orm/sqlite-core";

export const UNITS = ["pcs", "pack", "box", "pair"] as const;
export const MOVEMENT_TYPES = ["receipt", "withdrawal"] as const;

export const employees = sqliteTable("employees", {
  // AUTOINCREMENT keeps SQLite from reusing the id of a deleted Employee.
  id: integer("id").primaryKey({ autoIncrement: true }),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const sessions = sqliteTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  employeeId: integer("employee_id")
    .notNull()
    .references(() => employees.id, { onDelete: "cascade" }),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
});

export const products = sqliteTable(
  "products",
  {
    // AUTOINCREMENT keeps SQLite from reusing the id of a deleted Product.
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    // Stored in upper case, so the constraint does not depend on letter case.
    sku: text("sku").notNull().unique(),
    unit: text("unit", { enum: UNITS }).notNull(),
    // Changes only in the transaction that records a Movement (ADR 0003).
    stock: integer("stock").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    check("products_stock_not_negative", sql`${table.stock} >= 0`),
    check("products_unit_known", sql`${table.unit} in ${inlineList(UNITS)}`),
  ],
);

export const movements = sqliteTable(
  "movements",
  {
    // AUTOINCREMENT keeps SQLite from ever reusing the id of a Movement.
    id: integer("id").primaryKey({ autoIncrement: true }),
    // Neither key cascades: every Movement must keep its Product and its author.
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    employeeId: integer("employee_id")
      .notNull()
      .references(() => employees.id),
    type: text("type", { enum: MOVEMENT_TYPES }).notNull(),
    quantity: integer("quantity").notNull(),
    note: text("note"),
    idempotencyKey: text("idempotency_key").notNull(),
    recordedAt: integer("recorded_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    unique("movements_employee_idempotency_key_unique").on(
      table.employeeId,
      table.idempotencyKey,
    ),
    // Serves the history of one Product by descending id.
    index("movements_product_id_id_index").on(table.productId, table.id),
    check("movements_quantity_positive", sql`${table.quantity} > 0`),
    check(
      "movements_type_known",
      sql`${table.type} in ${inlineList(MOVEMENT_TYPES)}`,
    ),
  ],
);

/** Inlines the values, because a check constraint cannot have bound parameters. */
function inlineList(values: readonly string[]) {
  return sql.raw(`(${values.map((value) => `'${value}'`).join(", ")})`);
}
