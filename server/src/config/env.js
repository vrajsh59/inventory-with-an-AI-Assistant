import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load server/.env first, then fallback to root .env if present
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

const isTest = process.env.NODE_ENV === "test";

export const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  isTest,
  port: Number(process.env.PORT || 5000),
  mongoUri: isTest
    ? process.env.MONGO_URI_TEST || "mongodb://127.0.0.1:27017/inventory_platform_test"
    : process.env.MONGO_URI || "mongodb://127.0.0.1:27017/inventory_platform",
  jwtSecret:
    process.env.JWT_SECRET ||
    (isTest ? "test-only-jwt-secret-key-do-not-use-in-prod" : "dev-insecure-secret-change-in-env"),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  geminiApiKey: process.env.GEMINI_API_KEY || "",
  geminiModel: process.env.GEMINI_MODEL || "gemini-4-hydrogen",
  aiProvider: process.env.AI_PROVIDER || "auto",
};
