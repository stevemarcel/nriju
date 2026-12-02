import mongoose from "mongoose";
import Payment from "../models/Payment.js";
import Order from "../models/Order.js";
import Coupon from "../models/Coupon.js";
import ActivityLog from "../models/ActivityLog.js";
import User from "../models/User.js";
import { fail } from "../utils/authSecurity.js";
import { expectedDomain } from "../utils/paystackPolicy.js";
import {
  refundKind,
  settledAttempt,
  verifiedRefundCharge,
  refundEvidence,
  nextRefundState,
} from "../utils/refundPolicy.js";
import { consumeStaffGrant } from "./staffAuthenticatorService.js";
import { createUserNotification } from "./notificationService.js";
import { paystackRequest } from "./paystackGateway.js";
import { formatNaira } from "../utils/money.js";
import { renderEmail } from "./emailTemplates.js";

const transaction = async (work) => {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(() => work(session));
  } finally {
    await session.endSession();
  }
};
const findPayment = async (id, session = null) => {
  const payment = await Payment.findOne({ _id: id, provider: "paystack" }).session(session);
  if (!payment) fail(404, "Payment not found.");
  return payment;
};
// ! Never check a refund with credentials for the other payment environment.
const checkEnvironment = (refund) => {
  if (!expectedDomain() || expectedDomain() !== refund.domain)
    fail(409, "Switch to the matching Paystack environment before checking this refund.");
};
const updateHistory = (order, refund) => {
  const entry = {
    reference: refund.reference,
    amount: refund.amount,
    kind: refund.kind,
    state: refund.state,
    domain: refund.domain,
    processedAt: refund.processedAt,
  };
  const index = order.refunds.findIndex((item) => item.reference === refund.reference);
  if (index === -1) order.refunds.push(entry);
  else order.refunds.set(index, entry);
};
const audit = (order, refund, state, actor, session) =>
  ActivityLog.create(
    [
      {
        ...(actor ? { user: actor, actorRole: "superAdmin" } : { actorRole: "system" }),
        action: `payment.refund_${state}`,
        entity: "order",
        entityId: order._id,
        entityName: `Order #${order.orderNumber}`,
        actionType: state === "authorized" ? "create" : "status_toggle",
        description: `Refund ${refund.reference} for order ${order.orderNumber}: ${state}.`,
        changes: [
          { field: "Refund amount (kobo)", to: refund.amount },
          { field: "Refund kind", to: refund.kind },
          { field: "Environment", to: refund.domain },
        ],
      },
    ],
    { session },
  );
const notify = async (order, refund, session) => {
  if (!order.user) return;
  const user = await User.findById(order.user).select("name email").session(session);
  if (!user) return;
  const complete = refund.state === "processed";
  const title = `${complete ? "Refund processed" : "Refund requested"}${refund.domain === "test" ? " (test mode)" : ""}`;
  const message = complete
    ? `Paystack processed your ${formatNaira(refund.amount)} refund for order ${order.orderNumber}. Your bank may take additional time to credit your account.`
    : `A refund of ${formatNaira(refund.amount)} was authorized for order ${order.orderNumber}. We will check its status with Paystack.`;
  const link = `/account/orders?order=${order._id}`;
  await createUserNotification(
    {
      user: user._id,
      type: "payment",
      eventKey: `refund:${refund.reference}:${refund.state}`,
      title,
      message,
      link,
      entityType: "order",
      entityId: order._id,
      email: {
        to: user.email,
        toName: user.name,
        ...renderEmail({
          subject: title,
          eyebrow: "Nriju payments",
          name: user.name,
          paragraphs: [message],
          rows: [
            ["Order", order.orderNumber],
            ["Refund reference", refund.reference],
            ["Refund amount", formatNaira(refund.amount)],
            ["Status", refund.state],
          ],
          action: {
            url: `${process.env.CLIENT_URL.replace(/\/$/, "")}${link}`,
            label: "View my order",
          },
          notice:
            refund.domain === "test" ? "Test transaction. No real money was returned." : undefined,
        }),
      },
    },
    { session },
  );
};

// Reserve the operation and block fulfilment before making any gateway request.
// The fresh identity grant is consumed in the same transaction as the authorization.
export async function authorizeRefund(
  ctx,
  id,
  { grant, amount, kind, domain },
  gateway = paystackRequest,
) {
  if (ctx.user.role !== "superAdmin") fail(403, "Only the Super Admin can authorize refunds.");
  const initial = await findPayment(id);
  if (initial.refund) {
    checkEnvironment(initial.refund);
    if (
      initial.refund.amount !== amount ||
      initial.refund.kind !== kind ||
      initial.refund.domain !== domain
    )
      fail(409, "Refund details changed. Refresh and review the transaction.");
    if (initial.refund.state !== "authorized")
      fail(409, "This refund already exists. Check its status instead.");
    await transaction(async (session) => {
      await consumeStaffGrant(ctx, grant, "payment:refund", String(id), session);
    });
    return submitRefund(id, gateway);
  }
  const response = await gateway({
    path: `/transaction/verify/${encodeURIComponent(initial.paystackRef)}`,
  });
  const snapshot = await Order.findById(initial.order);
  const verified =
    response.status === true && verifiedRefundCharge(initial, snapshot, response.data);
  if (!verified || verified.amount !== amount || verified.domain !== domain)
    fail(409, "The original charge could not be verified for this refund. Reconcile it first.");
  const previous = await gateway({ path: `/refund?transaction=${verified.transactionId}` });
  if (previous.status !== true || !Array.isArray(previous.data) || previous.data.length !== 0)
    fail(
      409,
      "An existing or unverified gateway refund requires manual reconciliation before any new refund.",
    );
  await transaction(async (session) => {
    const payment = await findPayment(id, session);
    const order = await Order.findById(payment.order).session(session);
    if (
      !order ||
      refundKind(payment, order) !== kind ||
      !kind ||
      !verifiedRefundCharge(payment, order, response.data) ||
      payment.chargedAmount !== amount
    )
      fail(409, "This transaction is no longer eligible for the requested refund.");
    if (kind === "primary") {
      const others = await Payment.find({ order: order._id, _id: { $ne: payment._id } }).session(
        session,
      );
      if (!others.every(settledAttempt))
        fail(409, "Resolve all other payment attempts before refunding the main charge.");
    }
    const actor = await consumeStaffGrant(ctx, grant, "payment:refund", String(id), session);
    if (actor.role !== "superAdmin") fail(403, "Only the Super Admin can authorize refunds.");
    payment.refund = {
      reference: `NRJ-RF-${payment._id}`,
      ...verified,
      kind,
      state: "authorized",
      authorizedBy: actor._id,
      authorizedAt: new Date(),
    };
    payment.reviewReason = "refund_authorized";
    order.paymentReviewRequired = true;
    updateHistory(order, payment.refund);
    await payment.save({ session });
    await order.save({ session });
    await audit(order, payment.refund, "authorized", actor._id, session);
    await notify(order, payment.refund, session);
  });
  return submitRefund(id, gateway);
}

// Persist only evidence read back from Paystack; POST success means queued, not refunded.
export async function applyRefundEvidence(id, data) {
  return transaction(async (session) => {
    const payment = await findPayment(id, session);
    const refund = payment.refund;
    if (!refund) fail(409, "No authorized refund exists.");
    checkEnvironment(refund);
    const evidence = refundEvidence(refund, data);
    if (!evidence) fail(409, "Refund evidence does not match the authorized transaction.");
    const order = await Order.findById(payment.order).session(session);
    if (!order) fail(409, "Refund order is missing.");
    if (refund.state === "processed") return order;
    const oldState = refund.state;
    refund.gatewayId = evidence.gatewayId;
    refund.state = nextRefundState(oldState, evidence.state);
    refund.checkedAt = new Date();
    if (refund.state === "processed") {
      refund.processedAt = new Date();
      payment.status = "refunded";
      payment.reviewReason = "";
      // Primary charge: fulfilment was blocked at authorization. Never make potentially
      // perishable stock sellable automatically; staff must reconcile inventory separately.
      if (refund.kind === "primary") {
        if (
          order.paymentRef !== payment.paystackRef ||
          order.status !== "confirmed" ||
          order.paymentStatus !== "paid" ||
          order.completedAt ||
          order.handoffOtpVerifiedAt ||
          order.assignedCourier
        ) {
          // Preserve verified financial facts even if an operator changed fulfilment out of band.
          payment.reviewReason = "refund_order_conflict";
        } else {
          order.status = "refunded";
          order.paymentStatus = "refunded";
          if (order.coupon && order.couponRedeemedAt) {
            await Coupon.updateOne(
              { _id: order.coupon, usedCount: { $gt: 0 } },
              { $inc: { usedCount: -1 } },
              { session },
            );
            order.couponRedeemedAt = null;
          }
        }
      }
    } else {
      payment.reviewReason = `refund_${refund.state.replaceAll("-", "_")}`;
    }
    updateHistory(order, refund);
    await payment.save({ session });
    const others = await Payment.find({ order: order._id }).session(session);
    order.paymentReviewRequired = others.some((item) => Boolean(item.reviewReason));
    if (
      refund.state === "processed" &&
      refund.kind === "late" &&
      order.status === "cancelled" &&
      !order.paymentRef &&
      others.every(settledAttempt)
    )
      order.paymentStatus = "refunded";
    await order.save({ session });
    if (oldState !== refund.state) await audit(order, refund, refund.state, null, session);
    if (refund.state === "processed") await notify(order, refund, session);
    return order;
  });
}

const lookupRefund = async (refund, gateway) => {
  checkEnvironment(refund);
  const response = await gateway({
    path: `/refund?reference=${encodeURIComponent(refund.reference)}`,
  });
  if (response.status !== true || !Array.isArray(response.data) || response.data.length > 1)
    fail(503, "Refund status is unavailable. Check Paystack before retrying.");
  if (response.data.length === 0) return null;
  if (!refundEvidence(refund, response.data[0]))
    fail(409, "Refund evidence does not match the authorized transaction.");
  return response.data[0];
};
export async function refreshRefund(id, gateway = paystackRequest) {
  const payment = await findPayment(id);
  if (!payment.refund) fail(409, "No authorized refund exists.");
  if (payment.refund.state === "processed") return Order.findById(payment.order);
  const evidence = await lookupRefund(payment.refund, gateway);
  if (evidence) return applyRefundEvidence(id, evidence);
  fail(
    503,
    "Refund not yet found at Paystack. Check again or resume the authorized request from Admin Payments.",
  );
}
async function submitRefund(id, gateway) {
  const payment = await findPayment(id);
  if (payment.refund?.state !== "authorized") return refreshRefund(id, gateway);
  const refund = payment.refund;
  const existing = await lookupRefund(refund, gateway);
  if (existing) return applyRefundEvidence(id, existing);
  // A refund created directly in Paystack after authorization also requires review.
  const previous = await gateway({ path: `/refund?transaction=${refund.transactionId}` });
  if (previous.status !== true || !Array.isArray(previous.data) || previous.data.length !== 0) {
    // A concurrent request may already have created the same reference. Read it back only.
    return refreshRefund(id, gateway);
  }
  // Never use a different reference after a timeout, duplicate response or failed lookup.
  // Paystack rejects a second create using this same merchant refund reference.
  try {
    await gateway({
      path: "/refund",
      method: "POST",
      body: {
        transaction: refund.transactionId,
        reference: refund.reference,
        amount: refund.amount,
        currency: "NGN",
        customer_note: `Refund for order payment ${payment.paystackRef}`,
      },
    });
  } catch (error) {
    console.warn("Refund submission outcome uncertain:", error.code || error.name);
  }
  return refreshRefund(id, gateway);
}

// Signed external events can freeze an order but cannot establish a refund amount.
export async function flagExternalRefund(id) {
  return transaction(async (session) => {
    const payment = await findPayment(id, session);
    if (payment.refund || payment.reviewReason === "external_refund_review") return;
    const order = await Order.findById(payment.order).session(session);
    if (!order) return;
    payment.reviewReason = "external_refund_review";
    order.paymentReviewRequired = true;
    await payment.save({ session });
    await order.save({ session });
    await ActivityLog.create(
      [
        {
          actorRole: "system",
          action: "payment.external_refund_review",
          entity: "order",
          entityId: order._id,
          entityName: `Order #${order.orderNumber}`,
          actionType: "status_toggle",
          description: "An external Paystack refund requires manual reconciliation.",
        },
      ],
      { session },
    );
  });
}

let running = false;
export async function refreshOpenRefunds() {
  if (running || !expectedDomain()) return;
  running = true;
  try {
    const payments = await Payment.find({
      "refund.domain": expectedDomain(),
      "refund.state": { $in: ["authorized", "pending", "processing", "needs-attention", "failed"] },
    })
      .sort({ "refund.checkedAt": 1 })
      .limit(25)
      .select("_id");
    for (const payment of payments) {
      try {
        await refreshRefund(payment._id);
      } catch (error) {
        console.warn("Refund verification deferred:", error.code || error.name);
      } finally {
        await Payment.updateOne(
          { _id: payment._id, "refund.state": { $ne: "processed" } },
          { $set: { "refund.checkedAt": new Date() } },
        );
      }
    }
  } finally {
    running = false;
  }
}
