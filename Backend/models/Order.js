import mongoose from "mongoose";
import { addressSchema } from "./User.js";
import { integerKobo } from "./Product.js";
import { allocateOrderNumber } from "./OrderCounter.js";
import { ORDER_STATUSES } from "../utils/orderFulfilmentPolicy.js";

const stockAllocationSchema = new mongoose.Schema(
  {
    batch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Inventory",
      required: true,
    },
    quantity: { type: Number, required: true, min: 1 },
    // Cost snapshot in integer kobo; null means the batch cost was unknown.
    unitCost: { ...integerKobo(false), default: null },
  },
  { _id: false },
);

// Embedded order item snapshots selling price and batch cost at order time.
const orderItemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    name: { type: String, required: true },
    price: integerKobo(true),
    quantity: { type: Number, required: true, min: 1 },
    image: { type: String, default: "" },
    stockAllocations: { type: [stockAllocationSchema], default: [] },
    // Null if one or more allocated batches had unknown acquisition cost.
    costOfGoodsSold: { ...integerKobo(false), default: null },
  },
  { _id: true },
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: {
      type: String,
      unique: true,
      index: true,
      uppercase: true,
    },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    checkoutKey: { type: String, select: false, immutable: true },
    checkoutFingerprint: { type: String, select: false, immutable: true },
    guestEmail: { type: String, lowercase: true, trim: true },
    guestName: { type: String, trim: true },
    items: [orderItemSchema],
    shippingAddress: { type: addressSchema, required: true },
    deliveryMethod: {
      type: String,
      enum: ["own", "thirdparty", "pickup"],
      required: true,
    },
    deliveryFee: { ...integerKobo(false), default: 0 },
    subtotal: integerKobo(true),
    discount: { ...integerKobo(false), default: 0 },
    vatRateBasisPoints: { type: Number, min: 0, max: 10000, default: 750 },
    vatAmount: { ...integerKobo(false), default: 0 },
    coupon: { type: mongoose.Schema.Types.ObjectId, ref: "Coupon" },
    couponRedeemedAt: { type: Date, default: null },
    total: integerKobo(true),
    status: {
      type: String,
      enum: [...ORDER_STATUSES],
      default: "pending",
      index: true,
    },
    paymentMethod: {
      type: String,
      enum: ["paystack", "pay_on_delivery", "pay_at_pickup", "card", "cash"],
      default: "paystack",
    },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "pending", "paid", "failed", "collected", "reconciled", "refunded"],
      default: "pending",
      index: true,
    },
    paymentRef: { type: String, index: true },
    // Customer-safe refund history, synchronized with the payment ledger.
    refunds: {
      type: [
        {
          _id: false,
          reference: String,
          amount: Number,
          kind: String,
          state: String,
          domain: String,
          processedAt: Date,
        },
      ],
      default: [],
    },
    paymentAttemptRef: { type: String },
    paymentReviewRequired: { type: Boolean, default: false, index: true },
    paymentNextCheckAt: { type: Date, default: null },
    paymentCheckedAt: Date,
    paymentExpiresAt: { type: Date, default: null, index: true },
    pickupLocation: {
      location: { type: mongoose.Schema.Types.ObjectId, ref: "PickupLocation" },
      name: { type: String, default: "" },
      code: { type: String, default: "" },
      addressLine: { type: String, default: "" },
      city: { type: String, default: "" },
      state: { type: String, default: "" },
      openingHours: { type: String, default: "" },
    },
    assignedCourier: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    courierAssignedAt: { type: Date },
    pickupConfirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    handoffOtpVersion: { type: String, select: false },
    handoffOtpGeneratedAt: { type: Date },
    handoffOtpExpiresAt: { type: Date },
    handoffOtpVerifiedAt: { type: Date },
    handoffOtpAttemptCount: { type: Number, default: 0, min: 0 },
    collectedAmount: { ...integerKobo(false), default: null },
    collectionMethod: {
      type: String,
      enum: ["cash", "pos", "transfer", null],
      default: null,
    },
    collectionReference: { type: String, default: "" },
    collectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    collectedAt: { type: Date },
    reconciliationStatus: {
      type: String,
      enum: ["not_required", "pending", "reconciled"],
      default: "not_required",
      index: true,
    },
    trackingCode: { type: String, default: "" },
    logisticsProvider: { type: String, default: "", maxlength: 120 },
    deliveryEvidence: { type: String, default: "", maxlength: 500 },
    externalDeliveredBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    notes: { type: String, default: "" },
    // Idempotency guard: stock can only be restored once for a cancellation.
    stockRestoredAt: { type: Date, default: null },
    // Idempotency guards for denormalized Product.salesCount updates.
    salesCountedAt: { type: Date, default: null },
    salesCountReversedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null, index: true },
    nextReviewReminderAt: { type: Date, default: null, index: true },
    reviewReminderCount: { type: Number, default: 0, min: 0 },
    lastReviewReminderAt: { type: Date, default: null },
    reviewReminderStoppedAt: { type: Date, default: null },
    reviewReminderProcessingAt: { type: Date, default: null },
  },
  { timestamps: true },
);

const checkoutIndex = { user: 1, checkoutKey: 1 };
const checkoutIndexOptions = {
  unique: true,
  partialFilterExpression: { checkoutKey: { $type: "string" } },
  name: "unique_user_checkout_key",
};
orderSchema.index(checkoutIndex, checkoutIndexOptions);
const couponReservationIndex = { coupon: 1, status: 1, couponRedeemedAt: 1 };
orderSchema.index(couponReservationIndex);
orderSchema.index({ "pickupLocation.location": 1, deliveryMethod: 1, status: 1, completedAt: -1 });
// Hide internal checkout identity and OTP data even when explicitly selected.
orderSchema.set("toJSON", {
  transform: (_doc, ret) => {
    delete ret.handoffOtpVersion;
    delete ret.checkoutKey;
    delete ret.checkoutFingerprint;
    return ret;
  },
});

// Preserve existing references; allocate a number only when one is missing.
orderSchema.pre("save", async function () {
  if (!this.orderNumber) this.orderNumber = await allocateOrderNumber(this.constructor);
});

const Order = mongoose.model("Order", orderSchema);

// Fail closed on startup even when autoIndex is disabled.
export const ensureCheckoutIndexes = async () => {
  await Order.collection.createIndex({ orderNumber: 1 }, { unique: true });
  await Order.collection.createIndex(checkoutIndex, checkoutIndexOptions);
  await Order.collection.createIndex(couponReservationIndex);
};

export default Order;
export { orderItemSchema, stockAllocationSchema };
