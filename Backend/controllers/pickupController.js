import { issuePaymentReceipt } from "../services/paymentReceiptService.js";
import asyncHandler from "express-async-handler";
import mongoose from "mongoose";
import Order from "../models/Order.js";
import User from "../models/User.js";
import PickupLocation from "../models/PickupLocation.js";
import Setting from "../models/Setting.js";
import Payment from "../models/Payment.js";
import ActivityLog from "../models/ActivityLog.js";
import { deriveHandoffOtp, issueHandoffOtp } from "../services/handoffOtpService.js";
import {
  createHandoffCodeReissuedNotification,
  createOrderStatusNotification,
} from "../services/notificationService.js";
import {
  getUnreviewedOrderItems,
  scheduleReviewReminders,
} from "../services/reviewReminderService.js";
import { syncOrderProductSales } from "../services/productSalesService.js";
import { skipActivityLog, getActivityActorLabel } from "../utils/activityUtils.js";

import {
  isAdmin,
  baseScope,
  codeStatus,
  paymentEligible,
  serializePickupOrder,
} from "../utils/pickupPolicy.js";

// * Pickup search fields.
const PICKUP_SEARCH_FIELDS = [
  "orderNumber",
  "shippingAddress.name",
  "shippingAddress.phone",
  "guestName",
];

// * Pickup queue statuses.
const PICKUP_QUEUE_STATUSES = ["ready", "attention", "incoming"];

// ? Raise a request error with its HTTP status.
const fail = (message, status = 400) => {
  throw Object.assign(new Error(message), { status, statusCode: status });
};
// ? Validate a pickup order identifier.
const validId = (id) => typeof id === "string" && mongoose.isValidObjectId(id);
// ? Build a pickup queue status filter.
const statusFilter = (tab, now) => {
  const ready = { status: "ready_for_pickup" };
  const usable = {
    handoffOtpVerifiedAt: null,
    handoffOtpVersion: { $type: "string", $ne: "" },
    handoffOtpExpiresAt: { $gt: now },
    $or: [{ handoffOtpAttemptCount: { $lt: 5 } }, { handoffOtpAttemptCount: null }],
  };
  const eligible = {
    paymentReviewRequired: { $ne: true },
    stockRestoredAt: null,
    completedAt: null,
    $or: [
      { paymentMethod: "pay_at_pickup", paymentStatus: "unpaid" },
      { paymentMethod: "paystack", paymentStatus: { $in: ["paid", "reconciled"] } },
    ],
  };
  if (tab === "ready") return { ...ready, $and: [usable, eligible] };
  if (tab === "attention")
    return {
      ...ready,
      $or: [
        { handoffOtpVersion: null },
        { handoffOtpVersion: "" },
        { handoffOtpExpiresAt: null },
        { handoffOtpExpiresAt: { $lte: now } },
        { handoffOtpAttemptCount: { $gte: 5 } },
        { handoffOtpVerifiedAt: { $ne: null } },
        { $nor: [eligible] },
      ],
    };
  if (tab === "incoming") return { status: { $in: ["confirmed", "preparing"] } };
  if (tab === "collected") return { status: "picked_up" };
  if (tab === "all")
    return { status: { $in: ["confirmed", "preparing", "ready_for_pickup", "picked_up"] } };
  fail("Invalid pickup status filter.");
};
// @DESCRIPTION List pickup locations within the actor scope
// @ROUTE       GET /api/v1/pickup/locations
// @ACCESS      Pickup staff (assigned locations), Admin or Super Admin (staff authenticator enrolled for admins)
const listLocations = asyncHandler(async (req, res) => {
  const filter = isAdmin(req.user) ? {} : { _id: { $in: req.user.pickupLocationIds || [] } };
  const data = await PickupLocation.find(filter)
    .select("name code addressLine city state isActive")
    .sort({ sortOrder: 1, name: 1 })
    .lean();
  if (isAdmin(req.user)) {
    const staff = await User.find({ role: "pickupStaff" })
      .select("name email isActive pickupLocationIds")
      .lean();
    for (const loc of data)
      loc.staff = staff
        .filter((u) => (u.pickupLocationIds || []).some((id) => String(id) === String(loc._id)))
        .map(({ _id, name, email, isActive }) => ({ _id, name, email, isActive }));
  }
  res.json({ success: true, data });
});
// @DESCRIPTION List pickup orders within the actor scope
// @ROUTE       GET /api/v1/pickup/orders
// @ACCESS      Pickup staff (assigned locations), Admin or Super Admin (staff authenticator enrolled for admins)
const listOrders = asyncHandler(async (req, res) => {
  const { locationId, tab = "ready", search = "" } = req.query;
  const page = Number(req.query.page || 1);
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 100000 ||
    typeof search !== "string" ||
    search.length > 100
  )
    fail("Invalid pagination or search.");
  const scope = baseScope(req.user);
  if (locationId) {
    if (!validId(locationId)) fail("Invalid pickup location.");
    if (
      !isAdmin(req.user) &&
      !(req.user.pickupLocationIds || []).some((id) => String(id) === locationId)
    )
      fail("Pickup location not assigned.", 403);
    scope["pickupLocation.location"] = locationId;
  }
  const now = new Date();
  const day = new Date(now.getTime() + 3600000);
  day.setUTCHours(0, 0, 0, 0);
  // ! Convert local midnight in Lagos to its UTC instant.
  day.setTime(day.getTime() - 3600000);
  const query = { $and: [scope, statusFilter(tab, now)] };
  if (search.trim()) {
    const pattern = search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    query.$and.push({
      $or: PICKUP_SEARCH_FIELDS.map((key) => ({ [key]: { $regex: pattern, $options: "i" } })),
    });
  }
  const limit = 20;
  const [orders, total, ready, attention, incoming, collectedToday] = await Promise.all([
    Order.find(query)
      .select(
        "handoffOtpVersion orderNumber status paymentStatus paymentMethod paymentReviewRequired stockRestoredAt total pickupLocation shippingAddress.name shippingAddress.phone items.name items.quantity items.image handoffOtpGeneratedAt handoffOtpExpiresAt handoffOtpVerifiedAt handoffOtpAttemptCount completedAt pickupConfirmedBy collectionMethod collectedAmount createdAt",
      )
      .populate("pickupConfirmedBy", "name")
      .sort(
        tab === "collected"
          ? { completedAt: -1, _id: -1 }
          : { handoffOtpGeneratedAt: -1, createdAt: -1, _id: -1 },
      )
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Order.countDocuments(query),
    ...PICKUP_QUEUE_STATUSES.map((t) =>
      Order.countDocuments({ $and: [scope, statusFilter(t, now)] }),
    ),
    Order.countDocuments({ ...scope, status: "picked_up", completedAt: { $gte: day } }),
  ]);
  res.json({
    success: true,
    data: orders.map(serializePickupOrder),
    meta: { page, limit, total },
    stats: { ready, attention, incoming, collectedToday },
  });
});
// ? Execute pickup changes in a transaction.
const transaction = async (work) => {
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
};
// ? Reload the actor and check scoped pickup eligibility.
const findReady = async (req, session) => {
  if (!validId(req.params.id)) fail("Invalid order ID.");
  const actor = await User.findById(req.user._id).session(session);
  if (
    !actor?.isActive ||
    !actor.isVerified ||
    !["pickupStaff", "admin", "superAdmin"].includes(actor.role)
  )
    fail("Pickup access denied.", 403);
  const order = await Order.findOne({ _id: req.params.id, ...baseScope(actor) })
    .select("+handoffOtpVersion")
    .session(session);
  if (!order) fail("Pickup order not found.", 404);
  if (order.status !== "ready_for_pickup" || order.handoffOtpVerifiedAt || order.completedAt)
    fail("This order is not awaiting pickup.", 409);
  if (!paymentEligible(order)) fail("Order payment is not eligible for pickup.", 409);
  return order;
};
// ? Record pickup activity in the same transaction.
const audit = (req, order, action, description, changes, session) =>
  ActivityLog.create(
    [
      {
        user: req.user._id,
        actorRole: req.user.role,
        action,
        entity: "order",
        entityId: order._id,
        entityName: `Order #${order.orderNumber}`,
        actionType: action === "order.pickup_confirmed" ? "status_toggle" : "update",
        description: `${getActivityActorLabel(req)} ${description} for order #${order.orderNumber} at ${order.pickupLocation?.name || "pickup location"}.`,
        changes,
        ip: req.ip,
        userAgent: req.get("User-Agent") || "",
      },
    ],
    { session },
  );
// @DESCRIPTION Reissue a code for an eligible scoped pickup order
// @ROUTE       POST /api/v1/pickup/orders/:id/handoff-code/reissue
// @ACCESS      Pickup staff (assigned locations), Admin or Super Admin (staff authenticator enrolled for admins)
const reissuePickupCode = asyncHandler(async (req, res) => {
  const data = await transaction(async (session) => {
    const order = await findReady(req, session);
    if (codeStatus(order) === "valid" && order.handoffOtpVersion)
      fail("The current pickup code is still valid.", 409);
    if (order.handoffOtpGeneratedAt && order.handoffOtpGeneratedAt.getTime() > Date.now() - 60000)
      fail("Wait one minute before reissuing a code.", 429);
    const previous = order.handoffOtpExpiresAt;
    const setting = await Setting.findOne({ key: "handoff_otp_expiry_minutes" })
      .session(session)
      .lean();
    issueHandoffOtp(order, Math.max(15, Number(setting?.value) || 240));
    await order.save({ session });
    await createHandoffCodeReissuedNotification(order, {
      session,
      issuerLabel: "Nriju pickup staff",
    });
    await audit(
      req,
      order,
      "order.pickup_code_reissued",
      "reissued the pickup code",
      [{ field: "Code expiry", from: previous, to: order.handoffOtpExpiresAt }],
      session,
    );
    return { orderId: order._id, expiresAt: order.handoffOtpExpiresAt };
  });
  skipActivityLog(req);
  res.json({
    success: true,
    message: "New code issued. The customer can view it in their account.",
    data,
  });
});
// @DESCRIPTION Confirm an eligible pickup handoff and record offline payment when required
// @ROUTE       POST /api/v1/pickup/orders/:id/confirm or POST /api/v1/orders/:id/confirm-pickup
// @ACCESS      POST /api/v1/pickup/orders/:id/confirm: Pickup staff (assigned locations), Admin or Super Admin (staff authenticator enrolled for admins); POST /api/v1/orders/:id/confirm-pickup: Admin or Super Admin (staff authenticator enrolled)
const confirmPickup = asyncHandler(async (req, res) => {
  const { otp, amount, method, reference = "" } = req.body;
  if (typeof otp !== "string" || !/^\d{6}$/.test(otp)) fail("Enter the six-digit pickup code.");
  const result = await transaction(async (session) => {
    const order = await findReady(req, session);
    const offline = order.paymentMethod === "pay_at_pickup";
    if (offline) {
      if (
        !["cash", "pos", "transfer"].includes(method) ||
        !Number.isSafeInteger(amount) ||
        amount !== order.total ||
        amount < 0
      )
        fail("Record the full order total and a valid payment method.");
      if (
        typeof reference !== "string" ||
        reference.length > 200 ||
        (method !== "cash" && !reference.trim())
      )
        fail("Enter a valid POS or transfer reference.");
    }
    if (!order.handoffOtpVersion || codeStatus(order) !== "valid")
      fail("Pickup code is unavailable, expired or locked. Reissue before continuing.", 409);
    if (otp !== deriveHandoffOtp(order)) {
      order.handoffOtpAttemptCount = (order.handoffOtpAttemptCount || 0) + 1;
      await order.save({ session });
      await audit(
        req,
        order,
        "order.handoff_code_rejected",
        "submitted an incorrect pickup code",
        [
          {
            field: "Failed handoff attempts",
            from: order.handoffOtpAttemptCount - 1,
            to: order.handoffOtpAttemptCount,
          },
        ],
        session,
      );
      return { rejected: true, locked: order.handoffOtpAttemptCount >= 5 };
    }
    const now = new Date();
    order.handoffOtpVerifiedAt = now;
    order.pickupConfirmedBy = req.user._id;
    order.status = "picked_up";
    if (offline) {
      Object.assign(order, {
        collectedAmount: amount,
        collectionMethod: method,
        collectionReference: reference.trim(),
        collectedBy: req.user._id,
        collectedAt: now,
        paymentStatus: "collected",
        reconciliationStatus: "pending",
      });
      const [payment] = await Payment.create(
        [
          {
            order: order._id,
            provider: "offline",
            amount,
            channel: method,
            status: "collected",
            paidAt: now,
            collectedAmount: amount,
            collectedBy: req.user._id,
            collectedAt: now,
            collectionReference: reference.trim(),
            reconciliationStatus: "pending",
          },
        ],
        { session },
      );
      await issuePaymentReceipt(order, payment, session);
    }
    const reviewItems = await getUnreviewedOrderItems(order, { session });
    await scheduleReviewReminders(order, reviewItems, { session, completedAt: now });
    await syncOrderProductSales(order, "picked_up", session);
    await order.save({ session });
    await createOrderStatusNotification(order, "picked_up", {
      session,
      reviewItems,
      includeReviewInvitation: reviewItems.length > 0,
    });
    await audit(
      req,
      order,
      "order.pickup_confirmed",
      offline
        ? `verified the pickup code and recorded ${method.toUpperCase()} payment`
        : "verified the pickup code and completed collection",
      [
        { field: "Order status", from: "ready_for_pickup", to: "picked_up" },
        { field: "Handoff code", from: "Issued", to: "Verified" },
        ...(offline ? [{ field: "Payment status", from: "unpaid", to: "collected" }] : []),
      ],
      session,
    );
    return { orderId: order._id, status: order.status, paymentStatus: order.paymentStatus };
  });
  if (result.rejected)
    fail(
      result.locked
        ? "Too many incorrect attempts. Reissue the code."
        : "The pickup code is incorrect.",
      result.locked ? 429 : 409,
    );
  skipActivityLog(req);
  res.json({ success: true, data: result });
});
export { listLocations, listOrders, reissuePickupCode, confirmPickup };
