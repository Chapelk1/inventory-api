import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lte } from "drizzle-orm";
import type { Request, Response } from "express";
import type { Database } from "./db.ts";
import { employees, sessions } from "./schema.ts";

const SESSION_COOKIE = "session";
const SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

export type CurrentEmployee = Pick<
  typeof employees.$inferSelect,
  "id" | "email"
>;

/**
 * Stores a new Session and returns its raw token, which is never stored.
 * Also deletes all expired Sessions, so that they do not accumulate.
 */
export function createSession(
  db: Pick<Database, "insert" | "delete">,
  employeeId: number,
): string {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();

  db.delete(sessions)
    .where(lte(sessions.expiresAt, new Date(now)))
    .run();

  db.insert(sessions)
    .values({
      tokenHash: hashToken(token),
      employeeId,
      expiresAt: new Date(now + SESSION_LIFETIME_MS),
    })
    .run();

  return token;
}

/** Returns the Employee of a valid Session. */
export function findSessionEmployee(
  db: Database,
  token: string,
): CurrentEmployee | undefined {
  return (
    db
      .select({ id: employees.id, email: employees.email })
      .from(sessions)
      // The join rejects a Session left behind by a deletion without a cascade.
      .innerJoin(employees, eq(employees.id, sessions.employeeId))
      .where(
        and(
          eq(sessions.tokenHash, hashToken(token)),
          gt(sessions.expiresAt, new Date()),
        ),
      )
      .get()
  );
}

export function readSessionToken(req: Request): string | undefined {
  const prefix = `${SESSION_COOKIE}=`;

  return req.headers.cookie
    ?.split(";")
    .map((pair) => pair.trim())
    .find((pair) => pair.startsWith(prefix))
    ?.slice(prefix.length);
}

export function setSessionCookie(
  res: Response,
  token: string,
  secure: boolean,
): void {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure,
    maxAge: SESSION_LIFETIME_MS,
  });
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
