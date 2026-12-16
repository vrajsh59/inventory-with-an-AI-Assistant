import express from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { AuditLog, ADJUSTMENT_TYPES } from "../models/AuditLog.js";
import { requireAuth } from "../middleware/auth.js";
import { validateQuery } from "../middleware/validate.js";

const router = express.Router();

router.use(requireAuth);

const auditQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  productId: z.string().trim().optional(),
  type: z.enum(ADJUSTMENT_TYPES).optional(),
  since: z.string().datetime().optional(),
});

router.get("/", validateQuery(auditQuerySchema), async (req, res, next) => {
  try {
    const { page, limit, productId, type, since } = req.validatedQuery;
    const filter = { organizationId: req.user.organizationId };

    if (productId) {
      if (!mongoose.Types.ObjectId.isValid(productId)) {
        return res.json({
          items: [],
          pagination: { total: 0, page, limit, totalPages: 1 },
        });
      }
      filter.productId = productId;
    }

    if (type) {
      filter.type = type;
    }

    if (since) {
      filter.createdAt = { $gt: new Date(since) };
    }

    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      AuditLog.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
      AuditLog.countDocuments(filter),
    ]);

    return res.json({
      items,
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

export default router;
