import express, {
  type ErrorRequestHandler,
  type Express,
  type RequestHandler,
} from "express";
import { ApiError } from "./api-error.ts";
import type { Database } from "./db.ts";
import { jsonBody } from "./json-body.ts";
import { createRegisterHandler } from "./register.ts";

export interface AppOptions {
  db: Database;
  cookieSecure: boolean;
}

const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({
    error: { code: "NOT_FOUND", message: "Resource not found" },
  });
};

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof ApiError) {
    res.status(error.status).json({
      error: { code: error.code, message: error.message },
    });
    return;
  }

  console.error(error);
  res.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "Internal server error" },
  });
};

export function createApp({ db, cookieSecure }: AppOptions): Express {
  const app = express();

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  app.post("/register", jsonBody, createRegisterHandler(db, cookieSecure));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
