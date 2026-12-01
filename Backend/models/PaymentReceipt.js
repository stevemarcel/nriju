import mongoose from "mongoose";
// Immutable payment-time record; unique order key prevents duplicate receipts.
const schema = new mongoose.Schema(
  {
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true,
      unique: true,
      immutable: true,
    },
    payment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Payment",
      required: true,
      unique: true,
      immutable: true,
    },
    snapshot: { type: mongoose.Schema.Types.Mixed, required: true, immutable: true },
  },
  { timestamps: true },
);
export default mongoose.model("PaymentReceipt", schema);
