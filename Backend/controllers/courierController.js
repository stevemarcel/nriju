import { orderPublicView } from "../utils/orderPublicView.js";
import {
  COURIER_QUEUE_STATUSES,
  canAssignCourier,
  canStartDelivery,
  fulfilmentPaymentEligible,
} from "../utils/orderFulfilmentPolicy.js";
import { codeStatus } from "../utils/pickupPolicy.js";
import { issuePaymentReceipt } from "../services/paymentReceiptService.js";
import asyncHandler from "express-async-handler";
import mongoose from "mongoose";
import Order from "../models/Order.js";
import Payment from "../models/Payment.js";
import Setting from "../models/Setting.js";
import User from "../models/User.js";
import ActivityLog from "../models/ActivityLog.js";
import {
  createHandoffCodeReissuedNotification,
  createOrderStatusNotification,
} from "../services/notificationService.js";
import { deriveHandoffOtp, issueHandoffOtp } from "../services/handoffOtpService.js";
import { syncOrderProductSales } from "../services/productSalesService.js";
import {
  getUnreviewedOrderItems,
  scheduleReviewReminders,
} from "../services/reviewReminderService.js";
import { formatNairaFromKobo, recordActivity } from "../utils/activityUtils.js";

// * Supported offline collection methods.
const COLLECTION_METHODS = ["cash", "pos", "transfer"];

// ? Raise a request error with its HTTP status.
const fail = (message, status = 400) => {
  const error = new Error(message);
  error.status = status;
  error.statusCode = status;
  throw error;
};

// ? Execute courier changes in a transaction.
const runInTransaction = async (callback) => {
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      result = await callback(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
};

// ? Record rejected handoff attempts for audit.
const logRejectedHandoffAttempt = async ({ req, order, context }) => {
  const previousAttempts = Math.max(0, order.handoffOtpAttemptCount - 1);
  try {
    await ActivityLog.create({
      user: req.user._id,
      actorRole: req.user.role,
      action: "order.handoff_code_rejected",
      entity: "order",
      entityId: order._id,
      entityName: `Order #${order.orderNumber}`,
      actionType: "update",
      description: `${req.user.name} submitted an incorrect handoff code for ${context} on order #${order.orderNumber}.`,
      changes: [
        {
          field: "Failed handoff attempts",
          from: previousAttempts,
          to: order.handoffOtpAttemptCount,
        },
      ],
      ip: req.ip,
      userAgent: req.get("User-Agent") || "",
    });
  } catch (error) {
    console.error("Could not record rejected handoff attempt:", error.message);
  }
};

// @DESCRIPTION List orders assigned to the authenticated courier
// @ROUTE       GET /api/v1/courier/orders
// @ACCESS      Courier (assigned orders only)
const listCourierOrders = asyncHandler(async (req, res) => {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const [orders, completed] = await Promise.all([
    Order.find({
      assignedCourier: req.user._id,
      deliveryMethod: "own",
      status: { $in: COURIER_QUEUE_STATUSES },
    })
      .populate("items.product", "name images")
      .populate("user", "name phone email")
      .sort({ courierAssignedAt: -1, createdAt: -1 }),
    Order.find({
      assignedCourier: req.user._id,
      deliveryMethod: "own",
      status: "delivered",
      updatedAt: { $gte: startOfToday },
    })
      .select("orderNumber status total collectedAmount collectionMethod updatedAt")
      .sort({ updatedAt: -1 })
      .limit(5),
  ]);
  res.json({
    success: true,
    data: orders.map((order) => ({
      ...orderPublicView(order),
      canStartDelivery: canStartDelivery(order),
      paymentEligible: fulfilmentPaymentEligible(order),
    })),
    completed,
  });
});

// @DESCRIPTION Assign or reassign a courier to an eligible own-fleet order
// @ROUTE       PATCH /api/v1/orders/:id/assign-courier
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const assignCourier = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id) || !mongoose.isValidObjectId(req.body.courierId)) {
    fail("A valid order and courier are required.");
  }
  const { order, previousCourier, courier } = await runInTransaction(async (session) => {
    const order = await Order.findById(req.params.id)
      .populate("assignedCourier", "name")
      .session(session);
    const courier = await User.findOneAndUpdate(
      { _id: req.body.courierId, role: "courier", isActive: true, isVerified: true },
      { $inc: { staffVerificationSerial: 1 } },
      { returnDocument: "after", session, timestamps: false },
    );
    if (!order) fail("Order not found.", 404);
    if (!courier) fail("Active, email-verified courier not found.", 404);
    if (!canAssignCourier(order))
      fail(
        "Courier assignment is only available for eligible own-fleet orders before dispatch.",
        409,
      );
    const previousCourier = order.assignedCourier?.name || "Unassigned";
    order.assignedCourier = courier._id;
    order.courierAssignedAt = new Date();
    await order.save({ session });
    return { order, previousCourier, courier };
  });
  await order.populate("assignedCourier", "name email phone");
  recordActivity(req, {
    action: "order.courier_assigned",
    entity: "order",
    entityId: order._id,
    entityName: `Order #${order.orderNumber}`,
    actionType: "update",
    changes: [{ field: "Assigned courier", from: previousCourier, to: courier.name }],
    description: `assigned ${courier.name} to order #${order.orderNumber}`,
  });
  res.json({ success: true, data: order });
});

// @DESCRIPTION Dispatch an assigned ready order and issue its handoff code
// @ROUTE       POST /api/v1/courier/orders/:id/start
// @ACCESS      Courier (assigned orders only)
const startDelivery = asyncHandler(async (req, res) => {
  const delivery = await runInTransaction(async (session) => {
    const actor = await User.findOne({
      _id: req.user._id,
      role: "courier",
      isActive: true,
      isVerified: true,
    }).session(session);
    if (!actor) fail("Courier access denied.", 403);
    const order = await Order.findOne({
      _id: req.params.id,
      assignedCourier: req.user._id,
    })
      .select("+handoffOtpVersion")
      .session(session);
    if (!order) fail("Assigned order not found.", 404);
    if (!canStartDelivery(order))
      fail(
        "Only assigned, payment-eligible own-fleet orders marked Ready for delivery can be dispatched.",
        409,
      );

    const setting = await Setting.findOne({ key: "handoff_otp_expiry_minutes" })
      .session(session)
      .lean();
    const expiryMinutes = Math.max(15, Number(setting?.value) || 240);
    const previousStatus = order.status;
    order.status = "on_the_way";
    issueHandoffOtp(order, expiryMinutes);
    await order.save({ session });

    await createOrderStatusNotification(order, "on_the_way", { session });
    return {
      orderId: order._id,
      orderNumber: order.orderNumber,
      previousStatus,
      expiresAt: order.handoffOtpExpiresAt,
    };
  });
  recordActivity(req, {
    action: "order.delivery_started",
    entity: "order",
    entityId: delivery.orderId,
    entityName: `Order #${delivery.orderNumber}`,
    actionType: "status_toggle",
    changes: [
      { field: "Order status", from: delivery.previousStatus, to: "on_the_way" },
      { field: "Handoff code", from: "Not active", to: "Issued" },
    ],
    description: `started delivery for order #${delivery.orderNumber} and issued its handoff code`,
  });
  res.json({
    success: true,
    data: { orderId: delivery.orderId, expiresAt: delivery.expiresAt },
  });
});

// @DESCRIPTION Reissue the handoff code for an eligible assigned delivery
// @ROUTE       POST /api/v1/courier/orders/:id/handoff-code/reissue
// @ACCESS      Courier (assigned orders only)
const reissueHandoffCode = asyncHandler(async (req, res) => {
  const result = await runInTransaction(async (session) => {
    const actor = await User.findOne({
      _id: req.user._id,
      role: "courier",
      isActive: true,
      isVerified: true,
    }).session(session);
    if (!actor) fail("Courier access denied.", 403);
    const order = await Order.findOne({
      _id: req.params.id,
      assignedCourier: req.user._id,
    })
      .select("+handoffOtpVersion")
      .session(session);
    if (!order) fail("Assigned order not found.", 404);
    if (
      order.deliveryMethod !== "own" ||
      order.status !== "on_the_way" ||
      !fulfilmentPaymentEligible(order) ||
      order.completedAt ||
      order.handoffOtpVerifiedAt
    ) {
      fail("A handoff code can only be reissued for an active own-fleet delivery.", 409);
    }
    if (
      order.handoffOtpGeneratedAt &&
      order.handoffOtpGeneratedAt.getTime() > Date.now() - 60 * 1000
    ) {
      fail("Please wait one minute before issuing another handoff code.", 429);
    }

    const previousExpiry = order.handoffOtpExpiresAt;
    const setting = await Setting.findOne({ key: "handoff_otp_expiry_minutes" })
      .session(session)
      .lean();
    const expiryMinutes = Math.max(15, Number(setting?.value) || 240);
    issueHandoffOtp(order, expiryMinutes);
    await order.save({ session });
    await createHandoffCodeReissuedNotification(order, { session });

    return {
      orderId: order._id,
      orderNumber: order.orderNumber,
      previousExpiry,
      issuedAt: order.handoffOtpGeneratedAt,
      expiresAt: order.handoffOtpExpiresAt,
    };
  });

  recordActivity(req, {
    action: "order.handoff_code_reissued",
    entity: "order",
    entityId: result.orderId,
    entityName: `Order #${result.orderNumber}`,
    actionType: "update",
    changes: [
      { field: "Previous handoff code", from: "Active or expired", to: "Invalidated" },
      { field: "Handoff code", from: "Previous code", to: "Reissued" },
      { field: "Code expiry", from: result.previousExpiry, to: result.expiresAt },
    ],
    description: `reissued the handoff code for order #${result.orderNumber} and notified the customer`,
  });

  res.json({
    success: true,
    message: "A new handoff code was issued and the customer was notified.",
    data: {
      orderId: result.orderId,
      issuedAt: result.issuedAt,
      expiresAt: result.expiresAt,
    },
  });
});

// @DESCRIPTION Return a valid handoff code for the order owner
// @ROUTE       GET /api/v1/orders/:id/handoff-code
// @ACCESS      Authenticated (order owner only)
const getHandoffCode = asyncHandler(async (req, res) => {
  const order = await Order.findOne({
    _id: req.params.id,
    user: req.user._id,
  }).select("+handoffOtpVersion");
  if (!order) fail("Order not found.", 404);
  if (
    !(
      (order.deliveryMethod === "pickup" && order.status === "ready_for_pickup") ||
      (order.deliveryMethod === "own" && order.status === "on_the_way")
    ) ||
    !fulfilmentPaymentEligible(order)
  )
    fail("This order is not awaiting an eligible handoff.", 409);
  const validity = codeStatus(order);
  if (validity !== "valid" || order.completedAt)
    fail(
      "The handoff code is unavailable, expired, used or locked. Ask the courier or pickup staff for assistance.",
      409,
    );
  const code = deriveHandoffOtp(order);
  if (!code) fail("Handoff code is temporarily unavailable.", 503);

  res.set("Cache-Control", "no-store");
  res.json({
    success: true,
    data: {
      code,
      expiresAt: order.handoffOtpExpiresAt,
    },
  });
});

// @DESCRIPTION Confirm offline collection and delivery handoff for an assigned order
// @ROUTE       POST /api/v1/courier/orders/:id/collect
// @ACCESS      Courier (assigned orders only)
const confirmCollection = asyncHandler(async (req, res) => {
  const { otp, method, amount, reference = "" } = req.body;
  if (!COLLECTION_METHODS.includes(method)) fail("Select cash, POS, or transfer.");
  if (!Number.isSafeInteger(amount) || amount < 0) fail("Collected amount must be integer kobo.");
  if (
    typeof reference !== "string" ||
    reference.length > 200 ||
    (method !== "cash" && !reference.trim())
  ) {
    fail("A POS or transfer reference is required.");
  }

  if (typeof otp !== "string" || !/^\d{6}$/.test(otp)) fail("Enter the six-digit handoff code.");
  const outcome = await runInTransaction(async (session) => {
    const actor = await User.findOne({
      _id: req.user._id,
      role: "courier",
      isActive: true,
      isVerified: true,
    }).session(session);
    if (!actor) fail("Courier access denied.", 403);
    const currentOrder = await Order.findOne({
      _id: req.params.id,
      assignedCourier: actor._id,
      status: "on_the_way",
      deliveryMethod: "own",
      paymentMethod: "pay_on_delivery",
      paymentStatus: "unpaid",
    })
      .select("+handoffOtpVersion")
      .session(session);
    if (!currentOrder || !fulfilmentPaymentEligible(currentOrder) || currentOrder.completedAt)
      fail("This order is not eligible for this delivery handoff.", 409);
    const validity = codeStatus(currentOrder);
    if (validity !== "valid")
      fail(
        "The handoff code is unavailable, expired or locked. Request a new code.",
        validity === "locked" ? 429 : 409,
      );
    if (amount !== currentOrder.total)
      fail("The collected amount must match the order total.", 409);
    if (otp !== deriveHandoffOtp(currentOrder)) {
      currentOrder.handoffOtpAttemptCount = (currentOrder.handoffOtpAttemptCount || 0) + 1;
      await currentOrder.save({ session });
      return { rejected: true, order: currentOrder };
    }
    const now = new Date();
    currentOrder.handoffOtpVerifiedAt = now;
    currentOrder.collectedAmount = amount;
    currentOrder.collectionMethod = method;
    currentOrder.collectionReference = String(reference).trim();
    currentOrder.collectedBy = req.user._id;
    currentOrder.collectedAt = now;
    currentOrder.paymentStatus = "collected";
    currentOrder.reconciliationStatus = "pending";
    currentOrder.status = "delivered";
    const reviewItems = await getUnreviewedOrderItems(currentOrder, {
      session,
    });
    await scheduleReviewReminders(currentOrder, reviewItems, {
      session,
      completedAt: now,
    });
    await syncOrderProductSales(currentOrder, "delivered", session);
    await currentOrder.save({ session });

    const [payment] = await Payment.create(
      [
        {
          order: currentOrder._id,
          provider: "offline",
          amount: currentOrder.total,
          channel: method,
          status: "collected",
          paidAt: now,
          collectedAmount: amount,
          collectedBy: req.user._id,
          collectedAt: now,
          collectionReference: currentOrder.collectionReference,
          reconciliationStatus: "pending",
          customerEmail: currentOrder.guestEmail,
        },
      ],
      { session },
    );
    await issuePaymentReceipt(currentOrder, payment, session);
    await createOrderStatusNotification(currentOrder, "delivered", {
      session,
      reviewItems,
      includeReviewInvitation: reviewItems.length > 0,
    });
    return { order: currentOrder };
  });
  if (outcome.rejected) {
    await logRejectedHandoffAttempt({ req, order: outcome.order, context: "delivery handoff" });
    fail("The handoff code is incorrect.", outcome.order.handoffOtpAttemptCount >= 5 ? 429 : 409);
  }
  const completedOrder = outcome.order;
  recordActivity(req, {
    action: "order.delivery_payment_collected",
    entity: "order",
    entityId: completedOrder._id,
    entityName: `Order #${completedOrder.orderNumber}`,
    actionType: "status_toggle",
    changes: [
      { field: "Order status", from: "on_the_way", to: "delivered" },
      { field: "Payment status", from: "unpaid", to: "collected" },
      { field: "Collection method", from: "Not recorded", to: method },
      { field: "Handoff code", from: "Issued", to: "Verified" },
    ],
    description: `collected ${formatNairaFromKobo(amount)} by ${method.toUpperCase()} and confirmed handoff for order #${completedOrder.orderNumber}`,
  });
  res.json({ success: true, data: orderPublicView(completedOrder) });
});

// @DESCRIPTION Confirm prepaid delivery handoff for an assigned order
// @ROUTE       POST /api/v1/courier/orders/:id/handoff
// @ACCESS      Courier (assigned orders only)
const confirmPrepaidHandoff = asyncHandler(async (req, res) => {
  const { otp } = req.body;
  if (typeof otp !== "string" || !/^\d{6}$/.test(otp)) fail("Enter the six-digit handoff code.");
  const outcome = await runInTransaction(async (session) => {
    const actor = await User.findOne({
      _id: req.user._id,
      role: "courier",
      isActive: true,
      isVerified: true,
    }).session(session);
    if (!actor) fail("Courier access denied.", 403);
    const currentOrder = await Order.findOne({
      _id: req.params.id,
      assignedCourier: actor._id,
      status: "on_the_way",
      deliveryMethod: "own",
      paymentMethod: "paystack",
      paymentStatus: { $in: ["paid", "reconciled"] },
    })
      .select("+handoffOtpVersion")
      .session(session);
    if (!currentOrder || !fulfilmentPaymentEligible(currentOrder) || currentOrder.completedAt)
      fail("This order is not eligible for this delivery handoff.", 409);
    const validity = codeStatus(currentOrder);
    if (validity !== "valid")
      fail(
        "The handoff code is unavailable, expired or locked. Request a new code.",
        validity === "locked" ? 429 : 409,
      );
    if (otp !== deriveHandoffOtp(currentOrder)) {
      currentOrder.handoffOtpAttemptCount = (currentOrder.handoffOtpAttemptCount || 0) + 1;
      await currentOrder.save({ session });
      return { rejected: true, order: currentOrder };
    }
    const completedAt = new Date();
    currentOrder.handoffOtpVerifiedAt = completedAt;
    currentOrder.status = "delivered";
    const reviewItems = await getUnreviewedOrderItems(currentOrder, {
      session,
    });
    await scheduleReviewReminders(currentOrder, reviewItems, {
      session,
      completedAt,
    });
    await syncOrderProductSales(currentOrder, "delivered", session);
    await currentOrder.save({ session });
    await createOrderStatusNotification(currentOrder, "delivered", {
      session,
      reviewItems,
      includeReviewInvitation: reviewItems.length > 0,
    });
    return { order: currentOrder };
  });
  if (outcome.rejected) {
    await logRejectedHandoffAttempt({ req, order: outcome.order, context: "delivery handoff" });
    fail("The handoff code is incorrect.", outcome.order.handoffOtpAttemptCount >= 5 ? 429 : 409);
  }
  const completedOrder = outcome.order;
  recordActivity(req, {
    action: "order.prepaid_handoff_confirmed",
    entity: "order",
    entityId: completedOrder._id,
    entityName: `Order #${completedOrder.orderNumber}`,
    actionType: "status_toggle",
    changes: [
      { field: "Order status", from: "on_the_way", to: "delivered" },
      { field: "Handoff code", from: "Issued", to: "Verified" },
    ],
    description: `confirmed the prepaid customer handoff for order #${completedOrder.orderNumber}`,
  });
  res.json({ success: true, data: orderPublicView(completedOrder) });
});

// @DESCRIPTION Reconcile a verified eligible offline collection
// @ROUTE       PATCH /api/v1/orders/:id/reconcile
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const reconcileCollection = asyncHandler(async (req, res) => {
  const order = await runInTransaction(async (session) => {
    const order = await Order.findById(req.params.id).session(session);
    if (!order) fail("Order not found.", 404);
    if (
      order.paymentReviewRequired ||
      order.paymentStatus !== "collected" ||
      order.reconciliationStatus !== "pending" ||
      !(
        (order.deliveryMethod === "own" &&
          order.status === "delivered" &&
          order.paymentMethod === "pay_on_delivery") ||
        (order.deliveryMethod === "pickup" &&
          order.status === "picked_up" &&
          order.paymentMethod === "pay_at_pickup")
      )
    ) {
      fail("This order has no eligible pending collection to reconcile.", 409);
    }
    const payments = await Payment.find({
      order: order._id,
      provider: "offline",
      status: "collected",
      reconciliationStatus: "pending",
    }).session(session);
    if (
      payments.length !== 1 ||
      payments[0].amount !== order.total ||
      payments[0].collectedAmount !== order.total
    )
      fail(
        "The collection payment record does not match the order. Investigate before reconciling.",
        409,
      );
    const payment = payments[0];
    Object.assign(payment, {
      status: "reconciled",
      reconciliationStatus: "reconciled",
      reconciledBy: req.user._id,
      reconciledAt: new Date(),
    });
    await payment.save({ session });
    order.paymentStatus = "reconciled";
    order.reconciliationStatus = "reconciled";
    await order.save({ session });
    return order;
  });
  recordActivity(req, {
    action: "order.collection_reconciled",
    entity: "order",
    entityId: order._id,
    entityName: `Order #${order.orderNumber}`,
    actionType: "status_toggle",
    changes: [
      { field: "Payment status", from: "collected", to: "reconciled" },
      { field: "Reconciliation status", from: "pending", to: "reconciled" },
    ],
    description: `reconciled the offline collection for order #${order.orderNumber}`,
  });
  res.json({ success: true, data: order });
});

export {
  assignCourier,
  confirmCollection,
  confirmPrepaidHandoff,
  getHandoffCode,
  listCourierOrders,
  reissueHandoffCode,
  reconcileCollection,
  startDelivery,
};
