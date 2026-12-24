import { validationError } from "./api-error.ts";

export interface Credentials {
  /** Trimmed and lower-cased, as it is stored. */
  email: string;
  password: string;
}

/** Reads the fields that registration and login share, without checking their format. */
export function parseCredentials(body: unknown): Credentials {
  // The body is undefined when the request has none or it is not JSON.
  const { email, password } = (body ?? {}) as Record<string, unknown>;
  if (typeof email !== "string" || typeof password !== "string") {
    throw validationError(
      "email and password are required and must be strings",
    );
  }

  return { email: email.trim().toLowerCase(), password };
}
