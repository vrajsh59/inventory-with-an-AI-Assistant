import express from "express";
import { Transform } from "node:stream";
import { z } from "zod";
import { Product } from "../models/Product.js";
import { AuditLog, ADJUSTMENT_TYPES } from "../models/AuditLog.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import {
  AppError,
  validateBody,
  validateObjectIdParam,
  validateQuery,
} from "../middleware/validate.js";
import { adjustProductStock } from "../services/stockService.js";
import { emitToOrg } from "../services/socketService.js";

const router = express.Router();

router.use(requireAuth);

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(12),
  search: z.string().trim().max(100).optional(),
  category: z.string().trim().max(64).optional(),
  lowStockOnly: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

const createProductSchema = z.object({
  name: z.string().trim().min(1).max(120),
  sku: z.string().trim().min(1).max(64).toUpperCase(),
  category: z.string().trim().min(1).max(64),
  stock: z.number().int().min(0).max(1_000_000).default(0),
  reorderLevel: z.number().int().min(0).max(1_000_000).default(10),
});

// Stock is intentionally excluded from PATCH so every stock mutation goes through
// the atomic adjustment endpoint + audit log.
const updateProductSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    sku: z.string().trim().min(1).max(64).toUpperCase().optional(),
    category: z.string().trim().min(1).max(64).optional(),
    reorderLevel: z.number().int().min(0).max(1_000_000).optional(),
  })
  .strict()
  .refine((obj) => Object.keys(obj).length > 0, {
    message: "At least one editable field must be provided",
  });

const adjustStockSchema = z.object({
  type: z.enum(ADJUSTMENT_TYPES),
  quantity: z.number().int().min(1).max(1_000_000),
  reason: z.string().trim().max(240).optional().default(""),
});

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapeCsvCell(value) {
  let str = value === null || value === undefined ? "" : String(value);
  // Prevent CSV formula injection when opened in Excel/Sheets
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

router.get("/", validateQuery(listQuerySchema), async (req, res, next) => {
  try {
    const { page, limit, search, category, lowStockOnly } = req.validatedQuery;
    const filter = { organizationId: req.user.organizationId };

    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ name: regex }, { sku: regex }, { category: regex }];
    }

    if (category) {
      filter.category = category;
    }

    if (lowStockOnly) {
      filter.$expr = { $lte: ["$stock", "$reorderLevel"] };
    }

    const skip = (page - 1) * limit;

    const [items, total, categories] = await Promise.all([
      Product.find(filter).sort({ updatedAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
      Product.countDocuments(filter),
      Product.distinct("category", { organizationId: req.user.organizationId }),
    ]);

    return res.json({
      items,
      categories: categories.sort(),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    return next(err);
  }
});

// Streamed CSV export scoped to organizationId (does not load full collection into memory)
router.get("/export", async (req, res, next) => {
  try {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="inventory-products.csv"');

    res.write("Name,SKU,Category,Stock,ReorderLevel,Status,UpdatedAt\n");

    const cursor = Product.find({ organizationId: req.user.organizationId })
      .sort({ name: 1 })
      .lean()
      .cursor();

    const csvTransform = new Transform({
      objectMode: true,
      transform(doc, _encoding, callback) {
        const status = doc.stock === 0 ? "Out of Stock" : doc.stock <= doc.reorderLevel ? "Low Stock" : "Healthy";
        const row = [
          escapeCsvCell(doc.name),
          escapeCsvCell(doc.sku),
          escapeCsvCell(doc.category),
          escapeCsvCell(doc.stock),
          escapeCsvCell(doc.reorderLevel),
          escapeCsvCell(status),
          escapeCsvCell(doc.updatedAt ? new Date(doc.updatedAt).toISOString() : ""),
        ].join(",");
        callback(null, `${row}\n`);
      },
    });

    cursor.on("error", (err) => {
      if (!res.headersSent) {
        next(err);
      } else {
        res.destroy(err);
      }
    });

    csvTransform.on("error", (err) => {
      if (!res.headersSent) {
        next(err);
      } else {
        res.destroy(err);
      }
    });

    cursor.pipe(csvTransform).pipe(res);
  } catch (err) {
    return next(err);
  }
});

router.get("/:id", validateObjectIdParam("id"), async (req, res, next) => {
  try {
    const product = await Product.findOne({
      _id: req.params.id,
      organizationId: req.user.organizationId,
    }).lean();

    if (!product) {
      throw new AppError(404, "Product not found");
    }

    return res.json({ product });
  } catch (err) {
    return next(err);
  }
});

router.post("/", requireRole("admin"), validateBody(createProductSchema), async (req, res, next) => {
  try {
    const productDoc = await Product.create({
      ...req.body,
      organizationId: req.user.organizationId,
    });
    const product = productDoc.toObject();

    let auditLog = null;
    if (product.stock > 0) {
      const logDoc = await AuditLog.create({
        organizationId: req.user.organizationId,
        productId: product._id,
        productName: product.name,
        productSku: product.sku,
        userId: req.user.userId,
        userName: req.user.name,
        type: "in",
        quantity: product.stock,
        beforeStock: 0,
        afterStock: product.stock,
        reason: "Initial inventory",
      });
      auditLog = logDoc.toObject();
    }

    emitToOrg(req.user.organizationId, "product:created", { product, auditLog });

    if (product.stock <= product.reorderLevel) {
      emitToOrg(req.user.organizationId, "alert:low_stock", {
        productId: product._id.toString(),
        name: product.name,
        sku: product.sku,
        category: product.category,
        stock: product.stock,
        reorderLevel: product.reorderLevel,
        triggeredAt: product.createdAt,
      });
    }

    return res.status(201).json({ product, auditLog });
  } catch (err) {
    return next(err);
  }
});

router.patch(
  "/:id",
  requireRole("admin"),
  validateObjectIdParam("id"),
  validateBody(updateProductSchema),
  async (req, res, next) => {
    try {
      const updated = await Product.findOneAndUpdate(
        { _id: req.params.id, organizationId: req.user.organizationId },
        { $set: req.body },
        { new: true, runValidators: true }
      ).lean();

      if (!updated) {
        throw new AppError(404, "Product not found");
      }

      emitToOrg(req.user.organizationId, "product:updated", { product: updated });

      if (updated.stock <= updated.reorderLevel) {
        emitToOrg(req.user.organizationId, "alert:low_stock", {
          productId: updated._id.toString(),
          name: updated.name,
          sku: updated.sku,
          category: updated.category,
          stock: updated.stock,
          reorderLevel: updated.reorderLevel,
          triggeredAt: new Date().toISOString(),
        });
      }

      return res.json({ product: updated });
    } catch (err) {
      return next(err);
    }
  }
);

router.delete(
  "/:id",
  requireRole("admin"),
  validateObjectIdParam("id"),
  async (req, res, next) => {
    try {
      const deleted = await Product.findOneAndDelete({
        _id: req.params.id,
        organizationId: req.user.organizationId,
      }).lean();

      if (!deleted) {
        throw new AppError(404, "Product not found");
      }

      emitToOrg(req.user.organizationId, "product:deleted", {
        productId: deleted._id.toString(),
      });

      return res.json({ message: "Product deleted", productId: deleted._id });
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  "/:id/adjust",
  requireRole("admin", "staff"),
  validateObjectIdParam("id"),
  validateBody(adjustStockSchema),
  async (req, res, next) => {
    try {
      const result = await adjustProductStock({
        organizationId: req.user.organizationId,
        productId: req.params.id,
        userId: req.user.userId,
        userName: req.user.name,
        type: req.body.type,
        quantity: req.body.quantity,
        reason: req.body.reason,
      });

      return res.json(result);
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
