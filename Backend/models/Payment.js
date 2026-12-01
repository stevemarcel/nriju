import mongoose from "mongoose";
import { REFUND_STATES } from "../utils/refundPolicy.js";

const refundSchema = new mongoose.Schema(
  {
    reference: { type: String, required: true },
    transactionId: { type: Number, required: true },
    domain: { type: String, enum: ["test", "live"], required: true },
    amount: { type: Number, required: true, validate: Number.isSafeInteger, min: 1 },
    kind: { type: String, enum: ["primary", "duplicate", "late"], required: true },
    state: { type: String, enum: REFUND_STATES, required: true },
    authorizedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    authorizedAt: { type: Date, required: true },
    gatewayId: Number,
    checkedAt: Date,
    processedAt: Date,
  },
  { _id: false },
);

const paymentSchema = new mongoose.Schema(
  {
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true,
      index: true,
    },
    paystackRef: {
      type: String,
      unique: true,
      sparse: true,
      index: true,
    },
    provider: {
      type: String,
      enum: ["paystack", "offline"],
      default: "paystack",
      index: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "Payment amount must be integer kobo.",
      },
    }, // integer kobo - Paystack expects this natively, passes through unchanged
    channel: {
      type: String,
      trim: true,
      maxlength: 50,
    },
    status: {
      type: String,
      enum: [
        "pending",
        "success",
        "failed",
        "abandoned",
        "review",
        "collected",
        "reconciled",
        "refunded",
      ],
      default: "pending",
      index: true,
    },
    paidAt: { type: Date },
    requestedAmount: Number,
    chargedAmount: Number,
    gatewayFee: Number,
    customerFee: Number,
    gatewayStatus: String,
    gatewayDomain: String,
    checkedAt: Date,
    reviewReason: { type: String, default: "", index: true },
    refund: { type: refundSchema, default: undefined },
    authorizationUrl: { type: String, select: false },
    collectedAmount: {
      type: Number,
      min: 0,
      validate: {
        validator: (value) => value == null || Number.isInteger(value),
        message: "Collected amount must be integer kobo.",
      },
    },
    collectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    collectedAt: { type: Date },
    collectionReference: { type: String, default: "", trim: true },
    reconciliationStatus: {
      type: String,
      enum: ["not_required", "pending", "reconciled"],
      default: "not_required",
      index: true,
    },
    reconciledBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reconciledAt: { type: Date },
    customerEmail: { type: String, lowercase: true, trim: true },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

paymentSchema.index({ "refund.state": 1, "refund.checkedAt": 1 });

export default mongoose.model("Payment", paymentSchema);
