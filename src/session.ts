import { createHash, randomBytes } from "node:crypto";
import type { Response } from "express";
import type { Database } from "./db.ts";
import { sessions } from "./schema.ts";

const SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

/** Stores a new Session and returns its raw token, which is never stored. */
export function createSession(
  db: Pick<Database, "insert">,
  employeeId: number,
): string {
  const token = randomBytes(32).toString("base64url");

  db.insert(sessions)
    .values({
      tokenHash: hashToken(token),
      employeeId,
      expiresAt: new Date(Date.now() + SESSION_LIFETIME_MS),
    })
    .run();

  return token;
}

export function setSessionCookie(
  res: Response,
  token: string,
  secure: boolean,
): void {
  res.cookie("session", token, {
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
