import mongoose from "mongoose";

const checkoutAttemptSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    key: { type: String, required: true },
    fingerprint: { type: String },
    state: { type: String, enum: ["pending", "completed", "abandoned"], required: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Order" },
    serial: { type: Number, default: 0 },
  },
  { timestamps: true },
);

const attemptIndex = { user: 1, key: 1 };
const attemptIndexOptions = { unique: true, name: "unique_checkout_attempt" };
checkoutAttemptSchema.index(attemptIndex, attemptIndexOptions);

const CheckoutAttempt = mongoose.model("CheckoutAttempt", checkoutAttemptSchema);

export const ensureCheckoutAttemptIndex = () =>
  CheckoutAttempt.collection.createIndex(attemptIndex, attemptIndexOptions);

export default CheckoutAttempt;
