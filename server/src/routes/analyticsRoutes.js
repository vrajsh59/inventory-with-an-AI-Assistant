import express from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { AuditLog } from "../models/AuditLog.js";
import { Product } from "../models/Product.js";
import { requireAuth } from "../middleware/auth.js";
import { validateQuery } from "../middleware/validate.js";

const router = express.Router();

router.use(requireAuth);

const movementQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(90).default(7),
});

router.get("/stock-movement", validateQuery(movementQuerySchema), async (req, res, next) => {
  try {
    const { days } = req.validatedQuery;
    const orgId = new mongoose.Types.ObjectId(req.user.organizationId);

    const startDate = new Date();
    startDate.setUTCHours(0, 0, 0, 0);
    startDate.setUTCDate(startDate.getUTCDate() - (days - 1));

    const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [dailyBuckets, productStats, recentChangesCount] = await Promise.all([
      AuditLog.aggregate([
        {
          $match: {
            organizationId: orgId,
            createdAt: { $gte: startDate },
          },
        },
        {
          $group: {
            _id: {
              $dateToString: { format: "%Y-%m-%d", date: "$createdAt" },
            },
            stockIn: {
              $sum: { $cond: [{ $eq: ["$type", "in"] }, "$quantity", 0] },
            },
            stockOut: {
              $sum: { $cond: [{ $eq: ["$type", "out"] }, "$quantity", 0] },
            },
            transactions: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Product.aggregate([
        { $match: { organizationId: orgId } },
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
      AuditLog.countDocuments({
        organizationId: orgId,
        createdAt: { $gte: last24h },
      }),
    ]);

    const bucketMap = new Map(dailyBuckets.map((b) => [b._id, b]));
    const timeline = [];
    for (let i = 0; i < days; i += 1) {
      const d = new Date(startDate);
      d.setUTCDate(startDate.getUTCDate() + i);
      const dateStr = d.toISOString().slice(0, 10);
      const bucket = bucketMap.get(dateStr);
      const stockIn = bucket?.stockIn || 0;
      const stockOut = bucket?.stockOut || 0;
      timeline.push({
        date: dateStr,
        label: d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
        stockIn,
        stockOut,
        netChange: stockIn - stockOut,
        transactions: bucket?.transactions || 0,
      });
    }

    const stats = productStats[0]
      ? {
          totalProducts: productStats[0].totalProducts,
          totalUnits: productStats[0].totalUnits,
          lowStockCount: productStats[0].lowStockCount,
          outOfStockCount: productStats[0].outOfStockCount,
          recentChanges24h: recentChangesCount,
        }
      : {
          totalProducts: 0,
          totalUnits: 0,
          lowStockCount: 0,
          outOfStockCount: 0,
          recentChanges24h: recentChangesCount,
        };

    return res.json({ timeline, stats });
  } catch (err) {
    return next(err);
  }
});

export default router;
