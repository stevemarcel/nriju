import { paystackRequest } from "./paystackGateway.js";
import { refreshRefund, flagExternalRefund } from "./refundService.js";
import mongoose from "mongoose";
import Coupon from "../models/Coupon.js";
import Order from "../models/Order.js";
import Payment from "../models/Payment.js";
import ActivityLog from "../models/ActivityLog.js";
import { issuePaymentReceipt } from "./paymentReceiptService.js";
import { createOrderStatusNotification, createUserNotification } from "./notificationService.js";
import {
  assessCharge,
  expectedDomain,
  successfulDisposition,
  terminalUnpaid,
} from "../utils/paystackPolicy.js";

const activity = (order, action, description, changes = []) => ({
  actorRole: "system",
  action,
  entity: "order",
  entityId: order._id,
  entityName: `Order #${order.orderNumber}`,
  actionType: "status_toggle",
  description,
  changes,
});
const rawFacts = (data) =>
  Object.fromEntries(
    Object.entries({
      status: data.status,
      reference: data.reference,
      domain: data.domain,
      currency: data.currency,
      amount: data.amount,
      requested_amount: data.requested_amount,
      fees: data.fees,
      channel: data.channel,
      paid_at: data.paid_at,
    }).filter(([, v]) => typeof v === "string" || typeof v === "number"),
  );

// ? Persist the provider result, order state, receipt and outbox in one transaction.
// A review is committed, not thrown from within a transaction (which rolls it back).
export async function applyGatewayResult(paymentId, data) {
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const p = await Payment.findById(paymentId).select("+authorizationUrl").session(session);
      if (!p) throw new Error("Payment not found");
      const order = await Order.findById(p.order).session(session);
      if (!order) throw new Error("Payment order not found");
      // Refund lifecycle owns the payment from authorization onward. A delayed charge
      // success must not recreate a receipt or reopen the review after refund completion.
      if (p.refund || p.reviewReason === "external_refund_review") {
        result = order;
        return;
      }
      const assessment = assessCharge(p, order, data);
      const disposition = successfulDisposition(p, order);
      // Don't downgrade a previously accepted payment on a delayed or inconsistent response.
      if (disposition === "replay") {
        result = order;
        return;
      }
      const before = p.status;
      const oldReason = p.reviewReason;
      p.checkedAt = new Date();
      p.gatewayStatus = typeof data.status === "string" ? data.status.slice(0, 50) : "unknown";
      p.gatewayDomain = typeof data.domain === "string" ? data.domain.slice(0, 20) : undefined;
      // Persist only the accounting facts; never store authorization/card/bank details.
      if (!p.authorizationUrl && p.metadata?.authorization_url)
        p.authorizationUrl = p.metadata.authorization_url;
      p.metadata = rawFacts(data);
      for (const [field, value] of [
        ["chargedAmount", data.amount],
        ["requestedAmount", data.requested_amount],
        ["gatewayFee", data.fees],
      ])
        if (Number.isSafeInteger(value) && value >= 0) p[field] = value;
      if (assessment.status === "success") {
        Object.assign(p, assessment, {
          status: "success",
          channel: data.channel,
          reviewReason: "",
        });
        if (disposition !== "confirm") {
          p.status = "review";
          p.reviewReason = disposition;
        }
      } else if (assessment.status === "review") {
        p.status = "review";
        p.reviewReason = assessment.reason;
      } else if (
        (p.status !== "review" && p.status !== "success" && p.status !== "refunded") ||
        (p.reviewReason === "gateway_outcome_unresolved" && terminalUnpaid(assessment.status))
      ) {
        p.status = assessment.status;
        p.reviewReason = "";
      }
      await p.save({ session });
      if (p.status === "success" && disposition === "confirm") {
        order.status = "confirmed";
        order.paymentStatus = "paid";
        order.paymentRef = p.paystackRef;
        order.paymentExpiresAt = null;
        if (order.coupon && !order.couponRedeemedAt) {
          await Coupon.updateOne({ _id: order.coupon }, { $inc: { usedCount: 1 } }, { session });
          order.couponRedeemedAt = new Date();
        }
        await order.save({ session });
        await issuePaymentReceipt(order, p, session);
        await createOrderStatusNotification(order, "confirmed", { session });
        await ActivityLog.create(
          [
            activity(
              order,
              "payment.paystack_confirmed",
              `Paystack verified payment for order #${order.orderNumber}.`,
              [
                { field: "Order amount (kobo)", to: order.total },
                { field: "Customer charged (kobo)", to: p.chargedAmount },
                { field: "Gateway fee (kobo)", to: p.gatewayFee },
              ],
            ),
          ],
          { session },
        );
      }
      const otherReview = await Payment.exists({
        order: order._id,
        reviewReason: { $exists: true, $nin: ["", null] },
      }).session(session);
      order.paymentReviewRequired = Boolean(otherReview);
      if (
        order.status === "pending" &&
        !order.paymentReviewRequired &&
        !["paid", "refunded"].includes(order.paymentStatus)
      ) {
        const unresolved = await Payment.exists({
          order: order._id,
          status: { $nin: ["failed", "abandoned"] },
        }).session(session);
        order.paymentStatus = unresolved ? "pending" : "failed";
      }
      order.paymentCheckedAt = new Date();
      await order.save({ session });
      if (p.reviewReason && (before !== p.status || oldReason !== p.reviewReason)) {
        await ActivityLog.create(
          [
            activity(
              order,
              "payment.review_required",
              `Payment for order #${order.orderNumber} needs reconciliation: ${p.reviewReason.replaceAll("_", " ")}.`,
              [{ field: "Payment review", from: oldReason || "Not required", to: p.reviewReason }],
            ),
          ],
          { session },
        );
        if (order.user)
          await createUserNotification(
            {
              user: order.user,
              type: "payment",
              eventKey: `payment:${p._id}:review`,
              title: "Payment needs verification",
              message: `We are checking the payment for order ${order.orderNumber}. Please do not pay again.`,
              link: `/account/orders?order=${order._id}`,
              entityType: "order",
              entityId: order._id,
            },
            { session },
          );
      }
      if (oldReason && !p.reviewReason)
        await ActivityLog.create(
          [
            activity(
              order,
              "payment.review_cleared",
              `Gateway re-verification resolved a payment review for order #${order.orderNumber}.`,
            ),
          ],
          { session },
        );
      if (terminalUnpaid(p.status) && before !== p.status)
        await ActivityLog.create(
          [
            activity(
              order,
              "payment.gateway_unpaid",
              `Paystack reported ${p.status} for order #${order.orderNumber}.`,
            ),
          ],
          { session },
        );
      result = order;
    });
    return result;
  } finally {
    await session.endSession();
  }
}
export async function verifyReference(payment) {
  if (payment.refund) return refreshRefund(payment._id);
  const response = await paystackRequest({
    path: `/transaction/verify/${encodeURIComponent(payment.paystackRef)}`,
  });
  if (!response.status || !response.data) throw new Error("Paystack verification is unavailable");
  if (
    response.data.reference === payment.paystackRef &&
    expectedDomain() &&
    response.data.domain === expectedDomain() &&
    ["reversed", "reversal pending", "reversal_pending"].includes(response.data.status)
  ) {
    await flagExternalRefund(payment._id);
    return Order.findById(payment.order);
  }
  return applyGatewayResult(payment._id, response.data);
}
export async function refreshOrderPayments(orderId) {
  const payments = await Payment.find({ order: orderId, provider: "paystack" }).sort({
    createdAt: 1,
  });
  let failedCheck = false;
  for (const payment of payments) {
    try {
      await verifyReference(payment);
    } catch {
      failedCheck = true;
    }
  }
  const order = await Order.findById(orderId);
  // Still process subsequent references if an older reference is unavailable.
  // Never interpret an incomplete set of checks as proof that all are unpaid.
  if (
    failedCheck &&
    !order.paymentReviewRequired &&
    !["paid", "refunded"].includes(order.paymentStatus)
  )
    throw new Error("Some payment references could not be verified");
  return order;
}

// Escalation is a hold, not abandonment. Continue bounded read-only checks for
// these unresolved attempts, without allowing a fresh charge or releasing stock.
let escalatedChecksRunning = false;
export async function refreshEscalatedPayments() {
  if (escalatedChecksRunning || !expectedDomain()) return;
  escalatedChecksRunning = true;
  try {
    const payments = await Payment.find({
      provider: "paystack",
      status: "review",
      reviewReason: "gateway_outcome_unresolved",
    })
      .sort({ checkedAt: 1 })
      .limit(25);
    for (const payment of payments) {
      try {
        await verifyReference(payment);
      } catch (error) {
        console.warn("Escalated payment verification deferred:", error.code || error.name);
      } finally {
        await Payment.updateOne(
          { _id: payment._id, reviewReason: "gateway_outcome_unresolved" },
          { $set: { checkedAt: new Date() } },
        );
      }
    }
  } finally {
    escalatedChecksRunning = false;
  }
}
