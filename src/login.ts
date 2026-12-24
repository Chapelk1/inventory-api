import { eq } from "drizzle-orm";
import type { RequestHandler } from "express";
import { ApiError } from "./api-error.ts";
import { parseCredentials } from "./credentials.ts";
import type { Database } from "./db.ts";
import { verifyPassword } from "./password.ts";
import { employees } from "./schema.ts";
import {
  createSession,
  readSessionToken,
  setSessionCookie,
} from "./session.ts";

export function createLoginHandler(
  db: Database,
  cookieSecure: boolean,
): RequestHandler {
  return async (req, res) => {
    const { email, password } = parseCredentials(req.body);
    const employee = db
      .select()
      .from(employees)
      .where(eq(employees.email, email))
      .get();

    // Verify even for an unknown email, so that the response time does not
    // reveal whether the email is registered.
    const isValid = await verifyPassword(password, employee?.passwordHash);
    if (!employee || !isValid) {
      throw new ApiError(
        401,
        "INVALID_CREDENTIALS",
        "The email or password is incorrect",
      );
    }

    const token = db.transaction((tx) =>
      createSession(tx, employee.id, readSessionToken(req)),
    );

    setSessionCookie(res, token, cookieSecure);
    res.json({ id: employee.id, email: employee.email });
  };
}
