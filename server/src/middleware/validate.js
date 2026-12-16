import mongoose from "mongoose";

/**
 * Custom operational HTTP error.
 */
export class AppError extends Error {
  constructor(statusCode, message, details = undefined) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

/**
 * Validates req.body using a Zod schema and replaces req.body with parsed data.
 */
export function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        error: "Validation failed",
        details: result.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      });
    }
    req.body = result.data;
    return next();
  };
}

/**
 * Validates req.query using a Zod schema and attaches parsed result to req.validatedQuery.
 */
export function validateQuery(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      return res.status(400).json({
        error: "Invalid query parameters",
        details: result.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      });
    }
    req.validatedQuery = result.data;
    return next();
  };
}

/**
 * Validates that a route parameter is a valid MongoDB ObjectId.
 * Returns 404 on invalid IDs so callers cannot probe resource existence across tenants.
 */
export function validateObjectIdParam(paramName = "id") {
  return (req, res, next) => {
    const value = req.params[paramName];
    if (!mongoose.Types.ObjectId.isValid(value)) {
      return res.status(404).json({ error: "Resource not found" });
    }
    return next();
  };
}
