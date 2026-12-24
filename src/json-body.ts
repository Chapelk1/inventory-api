import express, { type RequestHandler } from "express";
import { validationError } from "./api-error.ts";

const parseJson = express.json();

/** Parses a JSON body and reports a body that cannot be parsed as a validation error. */
export const jsonBody: RequestHandler = (req, res, next) => {
  parseJson(req, res, (error) => {
    // The parser gives its errors a status; 4xx means that the request is at fault.
    if (error?.status >= 400 && error.status < 500) {
      next(
        validationError("The request body is not valid JSON or is too large"),
      );
      return;
    }

    next(error);
  });
};
