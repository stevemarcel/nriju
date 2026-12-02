import Order from "../models/Order.js";
import Payment from "../models/Payment.js";
import { makeRefundConfirmation, validRefundReference } from "../utils/refundConfirmation.js";
import mongoose from "mongoose";

// Require ownership even for staff. Read existing evidence without contacting Paystack.
export const findRefundConfirmation = async (orderId, userId, reference) => {
  if (!mongoose.isValidObjectId(orderId) || !userId || !validRefundReference(reference))
    return null;
  const order = await Order.findOne({ _id: orderId, user: userId })
    .select("orderNumber refunds")
    .lean();
  if (!order) return null;
  const payment = await Payment.findOne({
    _id: reference.slice("NRJ-RF-".length),
    order: order._id,
    provider: "paystack",
    status: "refunded",
    "refund.reference": reference,
    "refund.state": "processed",
  }).lean();
  return makeRefundConfirmation(order, payment);
};
