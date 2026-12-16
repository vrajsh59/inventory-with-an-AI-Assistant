import mongoose from "mongoose";

const productSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Organization",
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 120,
    },
    sku: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 64,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      maxlength: 64,
    },
    stock: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: {
        validator: Number.isInteger,
        message: "Stock must be an integer",
      },
    },
    reorderLevel: {
      type: Number,
      required: true,
      min: 0,
      default: 10,
      validate: {
        validator: Number.isInteger,
        message: "Reorder level must be an integer",
      },
    },
  },
  { timestamps: true }
);

// SKUs are unique within an organization, not globally across tenants.
productSchema.index({ organizationId: 1, sku: 1 }, { unique: true });
productSchema.index({ organizationId: 1, category: 1, name: 1 });
productSchema.index({ organizationId: 1, stock: 1, reorderLevel: 1 });

export const Product = mongoose.model("Product", productSchema);
