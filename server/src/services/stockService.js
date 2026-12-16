import { Product } from "../models/Product.js";
import { AuditLog } from "../models/AuditLog.js";
import { AppError } from "../middleware/validate.js";
import { emitToOrg } from "./socketService.js";

/**
 * Atomically adjusts product stock (in/out) within a single organization.
 * Uses MongoDB single-document conditional atomic update (`stock: { $gte: quantity }`)
 * so stock can NEVER drop below zero even under heavy concurrent requests.
 */
export async function adjustProductStock({
  organizationId,
  productId,
  userId,
  userName,
  type,
  quantity,
  reason = "",
}) {
  const filter = {
    _id: productId,
    organizationId,
  };

  if (type === "out") {
    filter.stock = { $gte: quantity };
  }

  const delta = type === "in" ? quantity : -quantity;

  const updatedProduct = await Product.findOneAndUpdate(
    filter,
    { $inc: { stock: delta } },
    { new: true, runValidators: true }
  ).lean();

  if (!updatedProduct) {
    // Disambiguate: either the product does not exist in this org (404)
    // or stock was insufficient at the atomic write point (409).
    const existing = await Product.findOne({ _id: productId, organizationId }).lean();
    if (!existing) {
      throw new AppError(404, "Product not found");
    }
    throw new AppError(409, "Insufficient stock: adjustment would result in negative stock", {
      currentStock: existing.stock,
      requested: quantity,
    });
  }

  // Exact linearized before/after computed directly from the atomic post-update stock.
  const afterStock = updatedProduct.stock;
  const beforeStock = type === "in" ? afterStock - quantity : afterStock + quantity;

  const auditLogDoc = await AuditLog.create({
    organizationId,
    productId: updatedProduct._id,
    productName: updatedProduct.name,
    productSku: updatedProduct.sku,
    userId,
    userName,
    type,
    quantity,
    beforeStock,
    afterStock,
    reason,
  });

  const auditLog = auditLogDoc.toObject();

  emitToOrg(organizationId, "stock:updated", {
    product: updatedProduct,
    auditLog,
  });

  let lowStockAlert = null;
  if (updatedProduct.stock <= updatedProduct.reorderLevel) {
    lowStockAlert = {
      productId: updatedProduct._id.toString(),
      name: updatedProduct.name,
      sku: updatedProduct.sku,
      category: updatedProduct.category,
      stock: updatedProduct.stock,
      reorderLevel: updatedProduct.reorderLevel,
      triggeredAt: auditLog.createdAt,
    };
    emitToOrg(organizationId, "alert:low_stock", lowStockAlert);
  }

  return {
    product: updatedProduct,
    auditLog,
    lowStockAlert,
  };
}
