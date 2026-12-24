import type { RequestHandler } from "express";
import { ApiError } from "./api-error.ts";
import type { Database } from "./db.ts";
import {
  type CurrentEmployee,
  findSessionEmployee,
  readSessionToken,
} from "./session.ts";

declare global {
  namespace Express {
    interface Locals {
      // Set by the authentication check, so only protected handlers have them.
      employee: CurrentEmployee;
      sessionToken: string;
    }
  }
}

/** Lets a request through only with a valid Session. */
export function createAuthentication(db: Database): RequestHandler {
  return (req, res, next) => {
    const token = readSessionToken(req);
    const employee = token && findSessionEmployee(db, token);
    if (!token || !employee) {
      throw new ApiError(401, "UNAUTHENTICATED", "A valid session is required");
    }

    res.locals.employee = employee;
    res.locals.sessionToken = token;
    next();
  };
}
