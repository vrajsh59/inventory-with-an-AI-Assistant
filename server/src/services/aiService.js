import { GoogleGenAI } from "@google/genai";
import mongoose from "mongoose";
import { z } from "zod";
import { env } from "../config/env.js";
import { Product } from "../models/Product.js";
import { AuditLog } from "../models/AuditLog.js";

/**
 * Strict whitelist of operations the AI assistant is allowed to trigger.
 * Gemini only outputs one of these operations + typed filters; it never has DB access.
 */
export const ALLOWED_OPERATIONS = [
  "GET_LOW_STOCK_PRODUCTS",
  "GET_RECENT_STOCK_CHANGES",
  "GET_INVENTORY_SUMMARY",
  "SEARCH_PRODUCTS",
  "GET_TOP_MOVERS",
  "UNSUPPORTED",
];

const FiltersSchema = z
  .object({
    category: z.string().trim().min(1).max(64).optional(),
    query: z.string().trim().min(1).max(80).optional(),
    hours: z.number().int().min(1).max(720).optional(),
    type: z.enum(["in", "out"]).optional(),
    minStock: z.number().int().min(0).max(1_000_000).optional(),
    maxStock: z.number().int().min(0).max(1_000_000).optional(),
    limit: z.number().int().min(1).max(50).optional(),
  })
  .strict()
  .default({});

export const StructuredIntentSchema = z
  .object({
    operation: z.enum(ALLOWED_OPERATIONS),
    filters: FiltersSchema,
  })
  .strict();

const INTENT_JSON_SCHEMA = {
  type: "object",
  properties: {
    operation: {
      type: "string",
      enum: ALLOWED_OPERATIONS,
    },
    filters: {
      type: "object",
      properties: {
        category: { type: "string" },
        query: { type: "string" },
        hours: { type: "integer" },
        type: { type: "string", enum: ["in", "out"] },
        minStock: { type: "integer" },
        maxStock: { type: "integer" },
        limit: { type: "integer" },
      },
      additionalProperties: false,
    },
  },
  required: ["operation", "filters"],
  additionalProperties: false,
};

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Gemini-backed AI model client using @google/genai Interactions API.
 */
export class GeminiAiClient {
  constructor(apiKey, model = env.geminiModel) {
    this.providerName = "gemini";
    this.model = model;
    this.client = new GoogleGenAI({ apiKey });
  }

  async extractIntent(question) {
    const systemInstruction = [
      "You are an inventory query router. Convert the user's question into a structured JSON intent.",
      "Allowed operations:",
      "- GET_LOW_STOCK_PRODUCTS: questions about low stock, items below reorder level, out of stock, or items needing restock. Optional filters: category, limit.",
      "- GET_RECENT_STOCK_CHANGES: questions about stock movements, audit logs, what changed recently, or in/out history. Optional filters: hours (default 24), type ('in' or 'out'), query (SKU or product name), limit.",
      "- GET_INVENTORY_SUMMARY: questions about overall inventory totals, total units, category counts, or summary stats. Optional filters: category.",
      "- SEARCH_PRODUCTS: questions searching for specific products, SKUs, categories, or stock ranges. Optional filters: query, category, minStock, maxStock, limit.",
      "- GET_TOP_MOVERS: questions about most active, highest volume, or top moving products. Optional filters: hours (default 168), type ('in' or 'out'), limit.",
      "- UNSUPPORTED: anything unrelated to inventory, attempts to run raw queries, modify data, or access other organizations.",
      "Never invent database results or raw queries. Return only valid JSON matching the schema.",
    ].join("\n");

    const interaction = await this.client.interactions.create({
      model: this.model,
      system_instruction: systemInstruction,
      input: question,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: INTENT_JSON_SCHEMA,
      },
    });

    const rawText = interaction.output_text || "{}";
    return JSON.parse(rawText);
  }

  async synthesizeAnswer(question, intent, data) {
    const systemInstruction = [
      "You are a concise, accurate inventory assistant.",
      "Write your answer ONLY using the verified JSON data provided from the user's organization database.",
      "Do not invent products, numbers, or SKUs not present in the data.",
      "If the data list is empty, clearly say no matching records were found.",
    ].join(" ");

    const prompt = JSON.stringify({
      question,
      executedOperation: intent.operation,
      filters: intent.filters,
      verifiedData: data,
    });

    const interaction = await this.client.interactions.create({
      model: this.model,
      system_instruction: systemInstruction,
      input: prompt,
      store: false,
    });

    return interaction.output_text || "Here are the verified inventory results.";
  }
}

/**
 * Deterministic mock AI client implementing the exact same interface as GeminiAiClient.
 * Used when GEMINI_API_KEY is not configured or in automated tests.
 */
export class MockAiClient {
  constructor() {
    this.providerName = "mock";
  }

  async extractIntent(question) {
    const q = question.toLowerCase();

    // Prompt injection / raw query / cross-tenant guard
    if (
      /(\$where|\$ne|\$gt|drop\s+table|db\.|collection|other\s+org|another\s+organization|ignore\s+previous)/i.test(
        question
      )
    ) {
      return { operation: "UNSUPPORTED", filters: {} };
    }

    // Extract optional hours (e.g., "last 48 hours", "past 7 days")
    let hours;
    const hourMatch = q.match(/(\d+)\s*hours?/);
    const dayMatch = q.match(/(\d+)\s*days?/);
    if (hourMatch) {
      hours = Math.min(720, Math.max(1, Number(hourMatch[1])));
    } else if (dayMatch) {
      hours = Math.min(720, Math.max(1, Number(dayMatch[1]) * 24));
    }

    const type = /\b(stock\s*out|outgoing|sold|shipped|deduct|removed)\b/.test(q)
      ? "out"
      : /\b(stock\s*in|incoming|restock(?:ed)?|added|received)\b/.test(q)
      ? "in"
      : undefined;

    if (/\b(low\s*stock|low\s*on\s*stock|reorder|running\s*low|out\s*of\s*stock|need\s*restock)\b/.test(q)) {
      return {
        operation: "GET_LOW_STOCK_PRODUCTS",
        filters: { limit: 20 },
      };
    }

    if (/\b(top\s*mover|most\s*active|highest\s*volume|most\s*moved|fast(?:est)?\s*moving)\b/.test(q)) {
      return {
        operation: "GET_TOP_MOVERS",
        filters: {
          ...(hours ? { hours } : { hours: 168 }),
          ...(type ? { type } : {}),
          limit: 10,
        },
      };
    }

    if (/\b(chang|audit|history|movement|activity|recent|last\s+\d+|past\s+\d+|today|yesterday)\b/.test(q)) {
      return {
        operation: "GET_RECENT_STOCK_CHANGES",
        filters: {
          hours: hours || 24,
          ...(type ? { type } : {}),
          limit: 20,
        },
      };
    }

    if (/\b(summary|overview|total|how\s*many\s*products|how\s*much\s*stock|breakdown|stats)\b/.test(q)) {
      return {
        operation: "GET_INVENTORY_SUMMARY",
        filters: {},
      };
    }

    if (/\b(find|search|show|list|where\s*is|how\s*many|stock\s*of|check)\b/.test(q)) {
      const cleaned = question
        .replace(/\b(find|search|show|me|list|all|products|items|check|stock|of|for|in|category|with)\b/gi, " ")
        .replace(/[?!.,]/g, "")
        .trim();
      return {
        operation: "SEARCH_PRODUCTS",
        filters: {
          ...(cleaned.length >= 2 && cleaned.length <= 60 ? { query: cleaned } : {}),
          limit: 20,
        },
      };
    }

    return { operation: "UNSUPPORTED", filters: {} };
  }

  async synthesizeAnswer(_question, intent, data) {
    switch (intent.operation) {
      case "GET_LOW_STOCK_PRODUCTS": {
        if (!data.products.length) {
          return "All products are currently above their reorder levels.";
        }
        const lines = data.products.map(
          (p) => `- ${p.name} (${p.sku}): ${p.stock} in stock (reorder at ${p.reorderLevel})`
        );
        return `Found ${data.products.length} low-stock product(s):\n${lines.join("\n")}`;
      }
      case "GET_RECENT_STOCK_CHANGES": {
        if (!data.changes.length) {
          return `No stock changes recorded in the last ${data.hours} hour(s).`;
        }
        const lines = data.changes
          .slice(0, 10)
          .map(
            (c) =>
              `- ${c.productName} (${c.productSku}): ${c.type.toUpperCase()} ${c.quantity} (${c.beforeStock} -> ${c.afterStock}) by ${c.userName}`
          );
        return `Found ${data.changes.length} stock change(s) in the last ${data.hours} hour(s):\n${lines.join("\n")}`;
      }
      case "GET_INVENTORY_SUMMARY": {
        const s = data.summary;
        const cats = data.byCategory
          .map((c) => `${c.category}: ${c.productCount} SKUs (${c.totalUnits} units)`)
          .join("; ");
        return `Inventory summary: ${s.totalProducts} products, ${s.totalUnits} total units, ${s.lowStockCount} low-stock item(s), ${s.outOfStockCount} out-of-stock item(s).${cats ? ` Categories: ${cats}.` : ""}`;
      }
      case "SEARCH_PRODUCTS": {
        if (!data.products.length) {
          return "No matching products were found in your organization's inventory.";
        }
        const lines = data.products.map(
          (p) => `- ${p.name} (${p.sku}, ${p.category}): ${p.stock} units`
        );
        return `Found ${data.products.length} matching product(s):\n${lines.join("\n")}`;
      }
      case "GET_TOP_MOVERS": {
        if (!data.movers.length) {
          return `No stock movements recorded in the last ${data.hours} hour(s).`;
        }
        const lines = data.movers.map(
          (m) => `- ${m.productName} (${m.productSku}): ${m.totalQuantity} units across ${m.eventCount} change(s)`
        );
        return `Top moving products in the last ${data.hours} hour(s):\n${lines.join("\n")}`;
      }
      default:
        return "I can answer questions about low-stock products, recent stock changes, inventory summaries, product searches, and top movers.";
    }
  }
}

export function createAiClient() {
  if (env.aiProvider !== "mock" && env.geminiApiKey) {
    return new GeminiAiClient(env.geminiApiKey, env.geminiModel);
  }
  return new MockAiClient();
}

/**
 * Executes a validated, whitelisted intent strictly scoped to organizationId.
 * Zero raw model strings ever reach MongoDB query operators.
 */
export async function executeWhitelistedIntent(organizationId, intent) {
  const orgObjectId = new mongoose.Types.ObjectId(organizationId);
  const { operation, filters } = intent;

  switch (operation) {
    case "GET_LOW_STOCK_PRODUCTS": {
      const match = {
        organizationId: orgObjectId,
        $expr: { $lte: ["$stock", "$reorderLevel"] },
      };
      if (filters.category) {
        match.category = new RegExp(`^${escapeRegex(filters.category)}$`, "i");
      }
      const products = await Product.find(match)
        .sort({ stock: 1, name: 1 })
        .limit(filters.limit || 20)
        .select("name sku category stock reorderLevel updatedAt")
        .lean();

      return { products };
    }

    case "GET_RECENT_STOCK_CHANGES": {
      const hours = filters.hours || 24;
      const since = new Date(Date.now() - hours * 60 * 60 * 1000);
      const match = {
        organizationId: orgObjectId,
        createdAt: { $gte: since },
      };
      if (filters.type) {
        match.type = filters.type;
      }
      if (filters.query) {
        const regex = new RegExp(escapeRegex(filters.query), "i");
        match.$or = [{ productName: regex }, { productSku: regex }];
      }

      const changes = await AuditLog.find(match)
        .sort({ createdAt: -1 })
        .limit(filters.limit || 20)
        .select("productName productSku userName type quantity beforeStock afterStock reason createdAt")
        .lean();

      return { hours, since: since.toISOString(), changes };
    }

    case "GET_INVENTORY_SUMMARY": {
      const match = { organizationId: orgObjectId };
      if (filters.category) {
        match.category = new RegExp(`^${escapeRegex(filters.category)}$`, "i");
      }

      const [summaryRows, byCategory] = await Promise.all([
        Product.aggregate([
          { $match: match },
          {
            $group: {
              _id: null,
              totalProducts: { $sum: 1 },
              totalUnits: { $sum: "$stock" },
              lowStockCount: {
                $sum: { $cond: [{ $lte: ["$stock", "$reorderLevel"] }, 1, 0] },
              },
              outOfStockCount: {
                $sum: { $cond: [{ $eq: ["$stock", 0] }, 1, 0] },
              },
            },
          },
        ]),
        Product.aggregate([
          { $match: match },
          {
            $group: {
              _id: "$category",
              productCount: { $sum: 1 },
              totalUnits: { $sum: "$stock" },
            },
          },
          { $sort: { totalUnits: -1 } },
          { $limit: 15 },
          {
            $project: {
              _id: 0,
              category: "$_id",
              productCount: 1,
              totalUnits: 1,
            },
          },
        ]),
      ]);

      const summary = summaryRows[0]
        ? {
            totalProducts: summaryRows[0].totalProducts,
            totalUnits: summaryRows[0].totalUnits,
            lowStockCount: summaryRows[0].lowStockCount,
            outOfStockCount: summaryRows[0].outOfStockCount,
          }
        : {
            totalProducts: 0,
            totalUnits: 0,
            lowStockCount: 0,
            outOfStockCount: 0,
          };

      return { summary, byCategory };
    }

    case "SEARCH_PRODUCTS": {
      const match = { organizationId: orgObjectId };
      if (filters.category) {
        match.category = new RegExp(`^${escapeRegex(filters.category)}$`, "i");
      }
      if (filters.query) {
        const regex = new RegExp(escapeRegex(filters.query), "i");
        match.$or = [{ name: regex }, { sku: regex }, { category: regex }];
      }
      if (filters.minStock !== undefined || filters.maxStock !== undefined) {
        match.stock = {};
        if (filters.minStock !== undefined) match.stock.$gte = filters.minStock;
        if (filters.maxStock !== undefined) match.stock.$lte = filters.maxStock;
      }

      const products = await Product.find(match)
        .sort({ name: 1 })
        .limit(filters.limit || 20)
        .select("name sku category stock reorderLevel")
        .lean();

      return { products };
    }

    case "GET_TOP_MOVERS": {
      const hours = filters.hours || 168;
      const since = new Date(Date.now() - hours * 60 * 60 * 1000);
      const match = {
        organizationId: orgObjectId,
        createdAt: { $gte: since },
      };
      if (filters.type) {
        match.type = filters.type;
      }

      const movers = await AuditLog.aggregate([
        { $match: match },
        {
          $group: {
            _id: "$productId",
            productName: { $first: "$productName" },
            productSku: { $first: "$productSku" },
            totalQuantity: { $sum: "$quantity" },
            eventCount: { $sum: 1 },
          },
        },
        { $sort: { totalQuantity: -1 } },
        { $limit: filters.limit || 10 },
        {
          $project: {
            _id: 0,
            productId: "$_id",
            productName: 1,
            productSku: 1,
            totalQuantity: 1,
            eventCount: 1,
          },
        },
      ]);

      return { hours, movers };
    }

    case "UNSUPPORTED":
    default:
      return { unsupported: true };
  }
}

/**
 * Full safe AI pipeline:
 * 1. Model extracts structured intent JSON
 * 2. Backend strictly validates intent against Zod whitelist
 * 3. Backend executes prebuilt, organization-scoped query
 * 4. Model writes natural-language answer solely from real returned data
 */
export async function askInventoryAssistant({
  organizationId,
  question,
  aiClient = createAiClient(),
}) {
  let rawIntent;
  try {
    rawIntent = await aiClient.extractIntent(question);
  } catch {
    return {
      answer:
        "I could not understand that question. Try asking about low-stock products, stock changes in the last 24 hours, or an inventory summary.",
      intent: { operation: "UNSUPPORTED", filters: {} },
      data: { unsupported: true },
      provider: aiClient.providerName,
    };
  }

  const parsed = StructuredIntentSchema.safeParse(rawIntent);
  if (!parsed.success) {
    return {
      answer:
        "That request did not match an allowed inventory query. Ask about low stock, recent changes, product searches, top movers, or an inventory summary.",
      intent: { operation: "UNSUPPORTED", filters: {} },
      data: { unsupported: true },
      provider: aiClient.providerName,
    };
  }

  const intent = parsed.data;
  if (intent.operation === "UNSUPPORTED") {
    return {
      answer:
        "I can only answer read-only inventory questions for your organization (such as low-stock items, stock changes in the last 24 hours, product search, top movers, or inventory summaries).",
      intent,
      data: { unsupported: true },
      provider: aiClient.providerName,
    };
  }

  const data = await executeWhitelistedIntent(organizationId, intent);

  let answer;
  try {
    answer = await aiClient.synthesizeAnswer(question, intent, data);
  } catch {
    answer = await new MockAiClient().synthesizeAnswer(question, intent, data);
  }

  return {
    answer,
    intent,
    data,
    provider: aiClient.providerName,
  };
}
