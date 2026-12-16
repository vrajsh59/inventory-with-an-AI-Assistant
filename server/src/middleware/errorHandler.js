import { env } from "../config/env.js";
import { AppError } from "./validate.js";

/**
 * Central Express error handler.
 */
export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  // MongoDB duplicate key (e.g., duplicate email or duplicate SKU within organization)
  if (err?.code === 11000) {
    const fields = Object.keys(err.keyPattern || {});
    return res.status(409).json({
      error: fields.includes("sku")
        ? "A product with this SKU already exists in your organization"
        : fields.includes("email")
        ? "An account with this email already exists"
        : "Duplicate record conflict",
    });
  }

  if (err?.name === "ValidationError") {
    return res.status(400).json({ error: err.message });
  }

  if (!env.isTest) {
    console.error("[ServerError]", err);
  }

  return res.status(500).json({
    error: "Internal server error",
  });
}
