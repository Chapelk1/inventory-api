import express, {
  type ErrorRequestHandler,
  type Express,
  type RequestHandler,
} from "express";
import { ApiError } from "./api-error.ts";
import { createAuthentication } from "./authenticate.ts";
import type { Database } from "./db.ts";
import { jsonBody } from "./json-body.ts";
import { createLoginHandler } from "./login.ts";
import { createLogoutHandler } from "./logout.ts";
import {
  createListMovementsHandler,
  createRecordMovementHandler,
} from "./movements.ts";
import {
  createCreateProductHandler,
  createEditProductHandler,
  createGetProductHandler,
  createListProductsHandler,
  undecodableProductIdHandler,
} from "./products.ts";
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

  // Public routes. Every other route belongs below the authentication check.
  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  app.post("/register", jsonBody, createRegisterHandler(db, cookieSecure));
  app.post("/login", jsonBody, createLoginHandler(db, cookieSecure));

  app.use(createAuthentication(db));

  app.get("/me", (_req, res) => {
    res.json(res.locals.employee);
  });

  app.post("/logout", createLogoutHandler(db, cookieSecure));

  app.post("/products", jsonBody, createCreateProductHandler(db));
  app.get("/products", createListProductsHandler(db));
  app.get("/products/:id", createGetProductHandler(db));
  app.patch("/products/:id", jsonBody, createEditProductHandler(db));
  app.post(
    "/products/:id/receipts",
    jsonBody,
    createRecordMovementHandler(db, "receipt"),
  );
  app.post(
    "/products/:id/withdrawals",
    jsonBody,
    createRecordMovementHandler(db, "withdrawal"),
  );
  app.get("/products/:id/movements", createListMovementsHandler(db));
  app.use("/products", undecodableProductIdHandler);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
