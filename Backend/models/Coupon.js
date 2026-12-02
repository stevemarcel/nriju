import mongoose from "mongoose";
import { integerKobo } from "./Product.js";

// Discount money fields (minOrder, maxDiscount, and `value` for flat
// coupons) are INTEGER KOBO, matching Product prices. `value` for the
// percent type is a plain percentage (10 = 10%), not money.
const couponSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: [true, "Coupon code is required"],
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    type: {
      type: String,
      enum: ["percent", "flat", "freeship"],
      required: true,
    },
    value: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator(value) {
          return Number.isSafeInteger(value) && (this.type !== "percent" || value <= 100);
        },
        message: "Coupon value must be a safe integer; percentages cannot exceed 100.",
      },
    },
    minOrder: { ...integerKobo(false), default: 0 },
    // * Optional cap on percentage discounts.
    maxDiscount: { ...integerKobo(false), default: null },
    expiryDate: { type: Date, required: true, index: true },
    // * A null limit allows unlimited redemptions.
    usageLimit: {
      type: Number,
      default: null,
      min: 1,
      validate: (value) => value == null || Number.isSafeInteger(value),
    },
    usedCount: { type: Number, default: 0, min: 0 },
    reservationVersion: { type: Number, default: 0, select: false },
    // * An empty category list applies to all categories.
    applicableCategories: [{ type: mongoose.Schema.Types.ObjectId, ref: "Category" }],
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);

// Money semantics per type, in kobo
couponSchema.methods.discountKoboFor = function (subtotalKobo) {
  if (this.type === "flat") return this.value;
  if (this.type === "percent") {
    const cap = Math.round((subtotalKobo * this.value) / 100);
    return this.maxDiscount != null ? Math.min(cap, this.maxDiscount) : cap;
  }
  // ! Free shipping is applied to delivery fees, not merchandise discounts.
  if (this.type === "freeship") return 0;
  return 0;
};

export default mongoose.model("Coupon", couponSchema);
