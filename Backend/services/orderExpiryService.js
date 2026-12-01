import mongoose from "mongoose";
import Payment from "../models/Payment.js";
import { refreshOrderPayments } from "./paystackService.js";
import { mayReleaseStock } from "../utils/paystackPolicy.js";
import Order from "../models/Order.js";
import Product from "../models/Product.js";
import ActivityLog from "../models/ActivityLog.js";
import { restoreStockAllocations } from "./inventoryService.js";
import { createOrderStatusNotification } from "./notificationService.js";

const expireOrder = async (orderId) => {
  const session = await mongoose.startSession();
  let expiredOrder = null;
  try {
    await session.withTransaction(async () => {
      const order = await Order.findOne({
        _id: orderId,
        status: "pending",
        paymentStatus: { $in: ["pending", "failed"] },
        paymentReviewRequired: { $ne: true },
        paymentExpiresAt: { $lte: new Date() },
        stockRestoredAt: null,
        paymentMethod: "paystack",
      }).session(session);
      if (!order) return;
      const attempts = await Payment.find({ order: order._id, provider: "paystack" }).session(
        session,
      );
      if (
        !mayReleaseStock(attempts) ||
        (order.paymentAttemptRef &&
          !attempts.some((p) => p.paystackRef === order.paymentAttemptRef))
      )
        return;

      for (const item of order.items) {
        const product = await Product.findById(item.product).session(session);
        if (!product) throw new Error("Cannot restore missing product stock");
        await restoreStockAllocations(item.product, item.stockAllocations || [], session, {
          quantity: item.quantity,
          reason: `Stock released after payment expired for order ${order.orderNumber}`,
          referenceId: order._id,
          referenceLabel: order.orderNumber,
          fallbackUnitCost:
            Number.isSafeInteger(product.costPrice) && product.costPrice >= 0
              ? product.costPrice
              : null,
        });
      }

      order.status = "cancelled";
      order.paymentStatus = "failed";
      order.stockRestoredAt = new Date();
      await order.save({ session });
      await createOrderStatusNotification(order, "cancelled", { session });
      await ActivityLog.create(
        [
          {
            actorRole: "system",
            action: "order.payment_expired",
            entity: "order",
            entityId: order._id,
            entityName: `Order #${order.orderNumber}`,
            actionType: "status_toggle",
            description: `Nriju system cancelled order #${order.orderNumber} after its payment window expired and released the reserved stock.`,
            changes: [
              { field: "Order status", from: "pending", to: "cancelled" },
              { field: "Payment status", from: "pending", to: "failed" },
              { field: "Inventory reservation", from: "Reserved", to: "Released" },
            ],
          },
        ],
        { session },
      );
      expiredOrder = order;
    });
  } finally {
    await session.endSession();
  }
  return expiredOrder;
};

let expiryRunning = false;
const expirePendingPaymentOrders = async ({ limit = 50 } = {}) => {
  if (expiryRunning) return 0;
  expiryRunning = true;
  try {
    const expired = await Order.find({
      status: "pending",
      paymentStatus: { $in: ["pending", "failed"] },
      paymentReviewRequired: { $ne: true },
      paymentExpiresAt: { $lte: new Date() },
      stockRestoredAt: null,
      paymentMethod: "paystack",
      $or: [{ paymentNextCheckAt: null }, { paymentNextCheckAt: { $lte: new Date() } }],
    })
      .sort({ paymentNextCheckAt: 1, paymentExpiresAt: 1 })
      .select("_id")
      .limit(limit)
      .lean();

    for (const order of expired) {
      // Unavailable or nonterminal gateway results defer cancellation. Late success
      // after a confirmed terminal result is handled as a review, never fulfilment.
      try {
        await refreshOrderPayments(order._id);
        await expireOrder(order._id);
      } catch (error) {
        console.warn("Payment expiry verification deferred:", error.code || error.name);
      } finally {
        await Order.updateOne(
          { _id: order._id, status: "pending" },
          { $set: { paymentNextCheckAt: new Date(Date.now() + 5 * 60_000) } },
        );
      }
    }
    return expired.length;
  } finally {
    expiryRunning = false;
  }
};

export { expirePendingPaymentOrders };
