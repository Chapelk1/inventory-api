import type { RequestHandler } from "express";
import { ApiError, validationError } from "./api-error.ts";
import type { Database } from "./db.ts";
import { hashPassword } from "./password.ts";
import { employees } from "./schema.ts";
import { createSession, setSessionCookie } from "./session.ts";

const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_LENGTH = 128;

// Only the basic format is checked. Domain labels exclude the dot, so that a
// long invalid email cannot cause expensive backtracking.
const EMAIL_FORMAT = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

export function createRegisterHandler(
  db: Database,
  cookieSecure: boolean,
): RequestHandler {
  return async (req, res) => {
    const { email, password } = parseRegistration(req.body);
    const passwordHash = await hashPassword(password);

    const { employee, token } = db.transaction((tx) => {
      // The unique constraint decides, so simultaneous registrations are safe.
      const employee = tx
        .insert(employees)
        .values({ email, passwordHash, createdAt: new Date() })
        .onConflictDoNothing({ target: employees.email })
        .returning({ id: employees.id, email: employees.email })
        .get();
      if (!employee) {
        throw new ApiError(
          409,
          "EMAIL_TAKEN",
          "This email is already registered",
        );
      }

      return { employee, token: createSession(tx, employee.id) };
    });

    setSessionCookie(res, token, cookieSecure);
    res.status(201).json(employee);
  };
}

function parseRegistration(body: unknown): { email: string; password: string } {
  // The body is undefined when the request has none or it is not JSON.
  const { email, password } = (body ?? {}) as Record<string, unknown>;
  if (typeof email !== "string" || typeof password !== "string") {
    throw validationError(
      "email and password are required and must be strings",
    );
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (!EMAIL_FORMAT.test(normalizedEmail)) {
    throw validationError("email must be a valid email address");
  }

  // Count code points, so that an emoji is one character and not two.
  const passwordLength = [...password].length;
  if (
    passwordLength < MIN_PASSWORD_LENGTH ||
    passwordLength > MAX_PASSWORD_LENGTH
  ) {
    throw validationError(
      `password must have ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_LENGTH} characters`,
    );
  }

  return { email: normalizedEmail, password };
}
