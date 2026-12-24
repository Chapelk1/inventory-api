import type { RequestHandler } from "express";
import type { Database } from "./db.ts";
import { clearSessionCookie, deleteSession } from "./session.ts";

export function createLogoutHandler(
  db: Database,
  cookieSecure: boolean,
): RequestHandler {
  return (_req, res) => {
    deleteSession(db, res.locals.sessionToken);

    clearSessionCookie(res, cookieSecure);
    res.status(204).end();
  };
}
