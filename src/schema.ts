import { sql } from "drizzle-orm";
import { check, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const UNITS = ["pcs", "pack", "box", "pair"] as const;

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
    check(
      "products_unit_known",
      // A check constraint cannot have bound parameters, so the values are inlined.
      sql`${table.unit} in (${sql.raw(UNITS.map((unit) => `'${unit}'`).join(", "))})`,
    ),
  ],
);
