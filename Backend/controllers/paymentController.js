import asyncHandler from "express-async-handler";
import crypto from "node:crypto";
import mongoose from "mongoose";
import Order from "../models/Order.js";
import Payment from "../models/Payment.js";
import { orderPublicView } from "../utils/orderPublicView.js";
import { recordActivity, skipActivityLog } from "../utils/activityUtils.js";
import { trustedClientOrigins } from "../utils/trustedOrigins.js";
import {
  expectedDomain,
  mayReleaseStock,
  paymentState,
  terminalUnpaid,
} from "../utils/paystackPolicy.js";
import { verifyReference, refreshOrderPayments } from "../services/paystackService.js";
import { paystackRequest } from "../services/paystackGateway.js";

import { authorizeRefund, flagExternalRefund, refreshRefund } from "../services/refundService.js";
import { staffContext } from "../services/staffAuthenticatorService.js";
import { refundKind } from "../utils/refundPolicy.js";

// ? Raise a request error with its HTTP status.
const fail = (message, status = 400) => {
  throw Object.assign(new Error(message), { status, statusCode: status });
};
// ? Resolve a trusted checkout callback URL.
const callbackUrlFor = (requested) => {
  const origins = trustedClientOrigins();
  try {
    const u = new URL(requested);
    if (origins.has(u.origin) && u.pathname === "/checkout/result")
      return `${u.origin}/checkout/result`;
  } catch {}
  return `${new URL(process.env.CLIENT_URL).origin}/checkout/result`;
};
// ? Project the order and its payment state.
const result = (order) => ({
  status: paymentState(order),
  order: orderPublicView(order),
});
// ? Load an owned Paystack order or reject the request.
const ownerOrder = async (id, user) => {
  if (!mongoose.isValidObjectId(id)) fail("Invalid order ID.");
  const order = await Order.findOne({ _id: id, user });
  if (!order) fail("Order not found.", 404);
  if (order.paymentMethod !== "paystack") fail("This is not an online-payment order.", 409);
  return order;
};
// ? Validate the provider checkout URL.
const safeCheckoutUrl = (value) => {
  try {
    const u = new URL(value);
    return u.origin === "https://checkout.paystack.com" && !u.username && !u.password
      ? u.href
      : null;
  } catch {
    return null;
  }
};
// ? Report temporary provider verification unavailability.
const checkUnavailable = () =>
  fail(
    "We could not check the payment with Paystack. Please check your orders before trying again.",
    503,
  );

// Reuse an existing checkout reference while its outcome is uncertain; create a
// new reference only after ALL older attempts are verified unpaid. A write to
// the order in the reservation transaction serializes competing initializations.
// @DESCRIPTION Initialize or resume Paystack checkout
// @ROUTE       POST /api/v1/payments/initialize
// @ACCESS      Authenticated (order owner only)
const initializePayment = asyncHandler(async (req, res) => {
  let order = await ownerOrder(req.body.orderId, req.user._id);
  const callback = callbackUrlFor(req.body.callbackUrl);
  if (
    order.paymentReviewRequired ||
    ["paid", "refunded"].includes(order.paymentStatus) ||
    order.status !== "pending"
  )
    return res.json({ success: true, data: result(order) });
  if (!expectedDomain()) fail("Paystack payment credentials are not configured or permitted.", 503);
  try {
    order = await refreshOrderPayments(order._id);
  } catch (error) {
    console.warn("Paystack operation deferred:", error.code || error.name);
    return checkUnavailable();
  }
  if (
    order.paymentReviewRequired ||
    ["paid", "refunded"].includes(order.paymentStatus) ||
    order.status !== "pending"
  )
    return res.json({ success: true, data: result(order) });
  if (!order.paymentExpiresAt || order.paymentExpiresAt.getTime() <= Date.now())
    fail(
      "This payment window has expired. Check the order status before placing another order.",
      409,
    );
  let reserved, existing, current;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      reserved = null;
      existing = null;
      current = await Order.findById(order._id).session(session);
      if (
        !current ||
        current.status !== "pending" ||
        current.paymentReviewRequired ||
        ["paid", "refunded"].includes(current.paymentStatus) ||
        !current.paymentExpiresAt ||
        current.paymentExpiresAt <= new Date()
      )
        return;
      const attempts = await Payment.find({ order: current._id, provider: "paystack" })
        .select("+authorizationUrl")
        .sort({ createdAt: -1 })
        .session(session);
      if (
        current.paymentAttemptRef &&
        !attempts.some((p) => p.paystackRef === current.paymentAttemptRef)
      )
        fail("A previous payment record is missing. Contact support before retrying.", 409);
      if (!mayReleaseStock(attempts)) {
        existing = attempts.find((p) => !terminalUnpaid(p.status) || p.reviewReason);
        return;
      }
      const reference = `NRJ-${Date.now()}-${crypto.randomBytes(8).toString("hex")}`;
      current.paymentAttemptRef = reference;
      current.paymentStatus = "pending";
      await current.save({ session });
      [reserved] = await Payment.create(
        [
          {
            order: current._id,
            paystackRef: reference,
            provider: "paystack",
            amount: current.total,
            status: "pending",
            customerEmail: req.user.email,
          },
        ],
        { session },
      );
    });
  } finally {
    await session.endSession();
  }
  if (!reserved) {
    if (
      existing?.status === "pending" &&
      existing.gatewayStatus === "ongoing" &&
      !existing.reviewReason &&
      safeCheckoutUrl(existing.authorizationUrl || existing.metadata?.authorization_url)
    )
      return res.json({
        success: true,
        data: {
          status: "checkout",
          reference: existing.paystackRef,
          authorization_url: safeCheckoutUrl(
            existing.authorizationUrl || existing.metadata?.authorization_url,
          ),
        },
      });
    return res.json({ success: true, data: result(current || order) });
  }
  // The reference is persisted BEFORE contacting the gateway. If initialization
  // times out, never silently start a second charge on the same order.
  let gateway;
  try {
    gateway = await paystackRequest({
      path: "/transaction/initialize",
      method: "POST",
      body: {
        email: req.user.email,
        amount: current.total,
        currency: "NGN",
        reference: reserved.paystackRef,
        callback_url: callback,
        metadata: {
          orderId: String(current._id),
          orderNumber: current.orderNumber,
          userId: String(req.user._id),
        },
      },
    });
  } catch (error) {
    console.warn("Paystack operation deferred:", error.code || error.name);
    return checkUnavailable();
  }
  const url = safeCheckoutUrl(gateway.data?.authorization_url);
  if (!gateway.status || !url || gateway.data?.reference !== reserved.paystackRef)
    return checkUnavailable();
  await Payment.updateOne({ _id: reserved._id }, { $set: { authorizationUrl: url } });
  const latest = await Order.findById(current._id);
  if (
    latest.paymentReviewRequired ||
    latest.status !== "pending" ||
    ["paid", "refunded"].includes(latest.paymentStatus)
  )
    return res.json({ success: true, data: result(latest) });
  recordActivity(req, {
    action: "payment.paystack_initialized",
    entity: "order",
    entityId: current._id,
    entityName: `Order #${current.orderNumber}`,
    actionType: "update",
    description: `Started Paystack checkout for order #${current.orderNumber}.`,
  });
  res.json({
    success: true,
    data: { status: "checkout", authorization_url: url, reference: reserved.paystackRef },
  });
});
// @DESCRIPTION Verify an owned Paystack payment reference
// @ROUTE       POST /api/v1/payments/verify/:reference
// @ACCESS      Authenticated (order owner only)
const verifyPayment = asyncHandler(async (req, res) => {
  const payment = await Payment.findOne({
    paystackRef: req.params.reference,
    provider: "paystack",
  });
  if (!payment) fail("Payment not found.", 404);
  await ownerOrder(payment.order, req.user._id);
  let order;
  try {
    order = await verifyReference(payment);
  } catch (error) {
    console.warn("Paystack operation deferred:", error.code || error.name);
    return checkUnavailable();
  }
  res.json({ success: true, data: result(order) });
});
// @DESCRIPTION Refresh payment status for an owned online order
// @ROUTE       POST /api/v1/payments/orders/:id/check
// @ACCESS      Authenticated (order owner only)
const checkOrderPayment = asyncHandler(async (req, res) => {
  const order = await ownerOrder(req.params.id, req.user._id);
  let refreshed;
  try {
    refreshed = await refreshOrderPayments(order._id);
  } catch (error) {
    console.warn("Paystack operation deferred:", error.code || error.name);
    return checkUnavailable();
  }
  res.json({ success: true, data: result(refreshed) });
});
// @DESCRIPTION List Paystack payments for administration
// @ROUTE       GET /api/v1/payments/admin
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const listPayments = asyncHandler(async (req, res) => {
  const page = Math.max(1, Math.min(10000, parseInt(req.query.page, 10) || 1));
  const query = { provider: "paystack" };
  if (req.query.status === "review") query.reviewReason = { $exists: true, $nin: ["", null] };
  else if (["pending", "success", "failed", "abandoned", "refunded"].includes(req.query.status))
    query.status = req.query.status;
  if (typeof req.query.search === "string" && req.query.search.trim()) {
    const search = req.query.search
      .trim()
      .slice(0, 100)
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(search, "i");
    const orders = await Order.find({ orderNumber: regex }).select("_id").limit(200).lean();
    query.$or = [{ paystackRef: regex }, { order: { $in: orders.map((o) => o._id) } }];
  }
  const fields =
    "order provider paystackRef amount chargedAmount requestedAmount customerFee gatewayFee gatewayStatus gatewayDomain status reviewReason paidAt checkedAt createdAt refund";
  const [data, total] = await Promise.all([
    Payment.find(query)
      .select(fields)
      .populate(
        "order",
        "orderNumber total status paymentStatus paymentReviewRequired paymentMethod paymentRef assignedCourier completedAt handoffOtpVerifiedAt stockRestoredAt salesCountedAt",
      )
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * 25)
      .limit(25)
      .lean(),
    Payment.countDocuments(query),
  ]);
  res.json({
    success: true,
    data: data.map((payment) => ({ ...payment, refundKind: refundKind(payment, payment.order) })),
    meta: { page, limit: 25, total },
  });
});
// @DESCRIPTION Refresh a Paystack payment from provider evidence
// @ROUTE       POST /api/v1/payments/admin/:id/verify
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const adminVerify = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) fail("Invalid payment ID.");
  const payment = await Payment.findOne({ _id: req.params.id, provider: "paystack" });
  if (!payment) fail("Payment not found.", 404);
  let order;
  try {
    order = await verifyReference(payment);
  } catch (error) {
    console.warn("Paystack operation deferred:", error.code || error.name);
    return checkUnavailable();
  }
  recordActivity(req, {
    action: "payment.admin_reverified",
    entity: "order",
    entityId: order._id,
    entityName: `Order #${order.orderNumber}`,
    actionType: "update",
    description: `Re-verified Paystack transaction for order #${order.orderNumber}.`,
  });
  res.json({ success: true, data: { status: paymentState(order), order } });
});
// @DESCRIPTION Authorize or resume a full verified Paystack refund.
// @ROUTE       POST /api/v1/payments/admin/:id/refund
// @ACCESS      Super Admin (staff authenticator enrolled and fresh staff verification)
const adminRefund = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) fail("Invalid payment ID.");
  skipActivityLog(req);
  const order = await authorizeRefund(staffContext(req), req.params.id, req.body || {});
  res.json({ success: true, data: result(order) });
});
// @DESCRIPTION Process signed Paystack charge and refund events
// @ROUTE       POST /api/v1/payments/webhook
// @ACCESS      Public endpoint (valid Paystack signature required)
const handleWebhook = asyncHandler(async (req, res) => {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  const signature = req.get("x-paystack-signature") || "";
  const expected =
    expectedDomain(secret || "") && req.rawBody
      ? crypto.createHmac("sha512", secret).update(req.rawBody).digest("hex")
      : "";
  if (
    !/^[a-f0-9]{128}$/.test(signature) ||
    !expected ||
    !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
  )
    fail("Invalid Paystack webhook signature.", 401);
  if (req.body.event === "charge.success") {
    const payment = await Payment.findOne({
      paystackRef: req.body.data?.reference,
      provider: "paystack",
    });
    // ! Webhook payload alone may omit requested_amount.
    if (payment) await verifyReference(payment);
    else
      console.warn(
        "Paystack successful webhook has no local payment reference; inspect Paystack dashboard.",
      );
  }
  if (
    [
      "refund.pending",
      "refund.processing",
      "refund.needs-attention",
      "refund.failed",
      "refund.processed",
    ].includes(req.body.event)
  ) {
    const event = req.body.data;
    if (
      typeof event?.transaction_reference === "string" &&
      expectedDomain() &&
      event.domain === expectedDomain()
    ) {
      const payment = await Payment.findOne({
        paystackRef: event.transaction_reference,
        provider: "paystack",
      });
      if (payment?.refund) await refreshRefund(payment._id);
      else if (payment) await flagExternalRefund(payment._id);
    }
  }
  res.status(200).json({ received: true });
});
export {
  initializePayment,
  verifyPayment,
  checkOrderPayment,
  listPayments,
  adminVerify,
  adminRefund,
  handleWebhook,
};
