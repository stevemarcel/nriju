import { orderPublicView } from "../utils/orderPublicView.js";
import {
  ORDER_STATUSES,
  adminStatusOptions,
  adminFulfilmentActions,
  canReissuePickupCode,
  canRepairDeliveryStatus,
} from "../utils/orderFulfilmentPolicy.js";
import Payment from "../models/Payment.js";
import { mayReleaseStock } from "../utils/paystackPolicy.js";
import { refreshOrderPayments } from "../services/paystackService.js";
import { receiptOrderIds } from "../services/paymentReceiptService.js";
import asyncHandler from "express-async-handler";
import mongoose from "mongoose";
import Order from "../models/Order.js";
import Review from "../models/Review.js";
import Product from "../models/Product.js";
import Coupon from "../models/Coupon.js";
import Setting from "../models/Setting.js";
import { deductStockFIFO, restoreStockAllocations } from "../services/inventoryService.js";
import { syncOrderProductSales } from "../services/productSalesService.js";
import {
  openCheckoutAttempt,
  lockCheckoutAttempt,
  completeCheckoutAttempt,
  closeCheckoutAttempt,
} from "../services/checkoutAttemptService.js";
import {
  checkoutKey,
  checkoutIntent,
  checkoutFingerprint,
  assertMatchingCheckout,
} from "../utils/checkoutIdentity.js";
import { recordActivity, skipActivityLog } from "../utils/activityUtils.js";
import { calculateCheckoutPricing } from "../services/checkoutPricingService.js";
import {
  createOrderReceivedNotification,
  createOrderStatusNotification,
} from "../services/notificationService.js";
import {
  COMPLETED_STATUSES,
  getUnreviewedOrderItems,
  scheduleReviewReminders,
} from "../services/reviewReminderService.js";
import { issueHandoffOtp } from "../services/handoffOtpService.js";

// * Supported fulfilment methods.
const DELIVERY_METHODS = ["own", "thirdparty", "pickup"];

// ? Raise a request error with its HTTP status.
const fail = (message, status = 400) => {
  const error = new Error(message);
  error.status = status;
  error.statusCode = status;
  throw error;
};

// ? Escape literal search text for a regular expression.
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ? Validate and calculate pagination parameters.
const getPagination = (req, defaultLimit = 10) => {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? defaultLimit);
  if (!Number.isInteger(page) || page < 1) fail("Page must be a positive integer.");
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    fail("Limit must be an integer between 1 and 100.");
  }
  return { page, limit, skip: (page - 1) * limit };
};

// ? Execute order changes in a transaction.
const runInTransaction = async (callback, options) => {
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      result = await callback(session);
    }, options);
    return result;
  } finally {
    await session.endSession();
  }
};

// ? Calculate acquisition cost from reserved stock allocations.
const calculateCostOfGoodsSold = (allocations) => {
  if (!allocations.length || allocations.some((allocation) => allocation.unitCost == null)) {
    return null;
  }
  return allocations.reduce(
    (total, allocation) => total + allocation.quantity * allocation.unitCost,
    0,
  );
};

// ? Populate order relations for response projection.
const populateOrder = (query) =>
  query
    .populate("items.product", "name images")
    .populate("coupon", "code")
    .populate("user", "name email avatar phone")
    .populate("assignedCourier", "name email phone")
    .populate("pickupLocation.location", "name code addressLine city state openingHours");

// ? Find an order owned by the checkout attempt user.
const findCheckoutOrder = (user, key, session) => {
  const query = Order.findOne({ user, checkoutKey: key }).select("+checkoutFingerprint");
  return session ? query.session(session) : query;
};

// @DESCRIPTION Find a previously submitted checkout belonging to the authenticated user.
// @ROUTE       GET /api/v1/orders/checkout-attempt
// @ACCESS      Authenticated (verified account)
const getCheckoutAttempt = asyncHandler(async (req, res) => {
  const key = checkoutKey(req.get("Idempotency-Key"));
  res.set("Cache-Control", "no-store");
  const order = await findCheckoutOrder(req.user._id, key);
  if (!order) fail("No order has been recorded for this checkout yet.", 404);
  res.json({ success: true, data: orderPublicView(order) });
});

// @DESCRIPTION Close an uncommitted checkout or recover the order that won the race.
// @ROUTE       POST /api/v1/orders/checkout-attempt/close
// @ACCESS      Authenticated (verified account)
const closeCheckout = asyncHandler(async (req, res) => {
  const key = checkoutKey(req.get("Idempotency-Key"));
  const attempt = await closeCheckoutAttempt(req.user._id, key);
  skipActivityLog(req);
  if (attempt.state === "completed") {
    const order = await findCheckoutOrder(req.user._id, key);
    if (!order) fail("The previous order could not be recovered. Contact support.", 409);
    return res.json({ success: true, data: { state: "completed", order: orderPublicView(order) } });
  }
  res.json({ success: true, data: { state: "abandoned" } });
});

// @DESCRIPTION Create a new authenticated order and reserve its stock FIFO.
// @ROUTE       POST /api/v1/orders
// @ACCESS      Authenticated (verified account)
const createOrder = asyncHandler(async (req, res) => {
  const key = checkoutKey(req.get("Idempotency-Key"));
  const intent = checkoutIntent(req.body);
  const fingerprint = checkoutFingerprint(intent);
  const { shippingAddress, deliveryMethod, couponCode, pickupLocationId, paymentMethod } = intent;

  const attempt = await openCheckoutAttempt(req.user._id, key, fingerprint);
  let result;
  try {
    result = await runInTransaction(
      async (session) => {
        const lockedAttempt = await lockCheckoutAttempt(attempt, session);
        // Replay before consulting stock, settings, price or coupon availability.
        const existing = await findCheckoutOrder(req.user._id, key, session);
        if (existing) {
          assertMatchingCheckout(existing, fingerprint);
          return { order: existing, created: false };
        }
        if (lockedAttempt.state === "completed")
          fail("The previous order could not be recovered. Contact support.", 409);
        const pricing = await calculateCheckoutPricing({
          items: intent.items,
          deliveryMethod,
          couponCode,
          pickupLocationId,
          shippingAddress,
          session,
        });
        const isPayOnDelivery = ["pay_on_delivery", "pay_at_pickup"].includes(paymentMethod);

        if (isPayOnDelivery && !pricing.payOnDelivery.enabled) {
          fail("Payment on delivery is not available for this order.", 409);
        }
        if (paymentMethod === "pay_at_pickup" && deliveryMethod !== "pickup") {
          fail("Pay at pickup requires store pickup.");
        }
        if (paymentMethod === "pay_on_delivery" && deliveryMethod !== "own") {
          fail("Payment on delivery is available only with Nriju own-fleet delivery.");
        }

        const orderShippingAddress =
          deliveryMethod === "pickup"
            ? {
                name: req.user.name,
                phone: req.user.phone || shippingAddress?.phone || "Not provided",
                line1: pricing.pickupLocation.addressLine,
                line2: pricing.pickupLocation.landmark || "",
                city: pricing.pickupLocation.city,
                state: pricing.pickupLocation.state,
              }
            : shippingAddress;

        const [order] = await Order.create(
          [
            {
              user: req.user._id,
              checkoutKey: key,
              checkoutFingerprint: fingerprint,
              items: pricing.orderItems,
              shippingAddress: orderShippingAddress,
              deliveryMethod,
              deliveryFee: pricing.deliveryFeeKobo,
              subtotal: pricing.subtotalKobo,
              discount: pricing.discountKobo,
              vatRateBasisPoints: pricing.vatRateBasisPoints,
              vatAmount: pricing.vatAmountKobo,
              coupon: pricing.coupon?._id,
              total: pricing.totalKobo,
              paymentMethod,
              paymentStatus: isPayOnDelivery ? "unpaid" : "pending",
              paymentExpiresAt: isPayOnDelivery ? null : new Date(Date.now() + 30 * 60 * 1000),
              status: isPayOnDelivery ? "confirmed" : "pending",
              pickupLocation: pricing.pickupLocation
                ? {
                    location: pricing.pickupLocation._id,
                    name: pricing.pickupLocation.name,
                    code: pricing.pickupLocation.code,
                    addressLine: pricing.pickupLocation.addressLine,
                    city: pricing.pickupLocation.city,
                    state: pricing.pickupLocation.state,
                    openingHours: pricing.pickupLocation.openingHours,
                  }
                : undefined,
            },
          ],
          { session },
        );

        // Deduct stock from oldest received batches and persist the exact allocation
        // on each order item for cancellation restoration and historical COGS.
        for (const orderItem of order.items) {
          const deduction = await deductStockFIFO(orderItem.product, orderItem.quantity, session, {
            type: "sale",
            referenceType: "order",
            referenceId: order._id,
            referenceLabel: order.orderNumber,
            reason: `Stock reserved for order ${order.orderNumber}`,
            performedBy: req.user._id,
          });

          orderItem.stockAllocations = deduction.allocations.map((allocation) => ({
            batch: allocation.batch,
            quantity: allocation.quantity,
            unitCost: allocation.unitCost,
          }));
          orderItem.costOfGoodsSold = calculateCostOfGoodsSold(deduction.allocations);
        }

        if (isPayOnDelivery && pricing.coupon) {
          await Coupon.updateOne(
            { _id: pricing.coupon._id },
            { $inc: { usedCount: 1 } },
            { session },
          );
          order.couponRedeemedAt = new Date();
        }

        await order.save({ session });

        if (isPayOnDelivery) {
          await createOrderReceivedNotification(order, { session });
        }

        await completeCheckoutAttempt(lockedAttempt, order._id, session);
        return { order, created: true };
      },
      { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } },
    );
  } catch (error) {
    // A competing transaction or a lost commit acknowledgement may have saved the order.
    // Read outside the aborted transaction; never reserve stock again for an existing key.
    const existing = await findCheckoutOrder(req.user._id, key);
    if (!existing) throw error;
    assertMatchingCheckout(existing, fingerprint);
    result = { order: existing, created: false };
  }

  const { order, created } = result;
  if (!created) {
    skipActivityLog(req);
    return res.status(200).json({
      success: true,
      message: "Existing order recovered.",
      data: orderPublicView(order),
    });
  }

  recordActivity(req, {
    action: "order.created",
    entity: "order",
    entityId: order._id,
    entityName: `Order #${order.orderNumber}`,
    actionType: "create",
    changes: [
      { field: "Order total", from: "Not placed", to: order.total },
      { field: "Order status", from: "Not placed", to: order.status },
      { field: "Payment method", from: "Not selected", to: order.paymentMethod },
      { field: "Payment status", from: "Not placed", to: order.paymentStatus },
      { field: "Delivery method", from: "Not selected", to: order.deliveryMethod },
    ],
    description: `placed order #${order.orderNumber} for ₦${(order.total / 100).toLocaleString("en-NG")}`,
  });

  res.status(201).json({
    success: true,
    message: "Order created.",
    data: orderPublicView(order),
  });
});

// @DESCRIPTION Get the authenticated user's order history.
// @ROUTE       GET /api/v1/orders
// @ACCESS      Authenticated (verified account)
const getMyOrders = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req, 10);
  const query = { user: req.user._id };

  if (req.query.status) {
    if (!ORDER_STATUSES.includes(req.query.status)) fail("Invalid order status.");
    query.status = req.query.status;
  }

  const [orders, total] = await Promise.all([
    populateOrder(Order.find(query).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit)),
    Order.countDocuments(query),
  ]);

  // One lookup per page, not a request per completed order. Reviews belong to
  // a user/product pair, so one review suppresses eligibility in repeat orders.
  const completedOrders = orders.filter((order) => COMPLETED_STATUSES.includes(order.status));
  const productIds = [
    ...new Set(
      completedOrders.flatMap((order) =>
        order.items
          .map((item) => item.product?._id)
          .filter(Boolean)
          .map(String),
      ),
    ),
  ];
  const reviews = productIds.length
    ? await Review.find({
        user: req.user._id,
        product: { $in: productIds },
        status: { $ne: "rejected" },
      })
        .select("product")
        .lean()
    : [];
  const reviewedIds = new Set(reviews.map((review) => String(review.product)));
  const receiptIds = await receiptOrderIds(orders);
  const data = orders.map((order) => ({
    hasReceipt: receiptIds.has(String(order._id)),
    ...orderPublicView(order),
    hasReviewableProducts:
      COMPLETED_STATUSES.includes(order.status) &&
      order.items.some((item) => item.product?._id && !reviewedIds.has(String(item.product._id))),
  }));
  res.json({ success: true, data, meta: { page, limit, total } });
});

// @DESCRIPTION Get one order for its owner or an administrator.
// @ROUTE       GET /api/v1/orders/:id
// @ACCESS      Authenticated (order owner, Admin or Super Admin)
const getOrderById = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) fail("Invalid order ID.");

  const order = await populateOrder(Order.findById(req.params.id));
  if (!order) fail("Order not found.", 404);

  const isAdmin = ["admin", "superAdmin"].includes(req.user.role);
  const isOwner = order.user && String(order.user._id) === String(req.user._id);
  if (!isAdmin && !isOwner) fail("Not authorized to view this order.", 403);
  if (!isOwner && isAdmin && req.user.staffAuthenticatorReady !== true)
    return res.status(403).json({
      success: false,
      code: "STAFF_AUTHENTICATOR_REQUIRED",
      message: "Set up your staff authenticator to continue.",
    });

  res.json({
    success: true,
    data:
      isAdmin && req.user.staffAuthenticatorReady === true
        ? { ...order.toJSON(), fulfilmentActions: adminFulfilmentActions(order) }
        : orderPublicView(order),
  });
});

// @DESCRIPTION Update order status/tracking and restore reserved stock on cancellation.
// @ROUTE       PATCH /api/v1/orders/:id/status
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const updateOrderStatus = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) fail("Invalid order ID.");

  const { status, trackingCode, logisticsProvider, deliveryEvidence } = req.body;
  if (req.body.deliveryMethod !== undefined)
    fail("The fulfilment method cannot be changed through the status endpoint.", 409);
  if (status !== undefined && !ORDER_STATUSES.includes(status)) {
    fail("Invalid order status.");
  }
  for (const [field, value, max] of [
    ["Tracking reference", trackingCode, 200],
    ["Logistics provider", logisticsProvider, 120],
    ["Delivery evidence", deliveryEvidence, 500],
  ]) {
    if (value !== undefined && (typeof value !== "string" || value.length > max))
      fail(`${field} must be text up to ${max} characters.`);
  }

  if (status === "cancelled") {
    const candidate = await Order.findById(req.params.id);
    if (candidate?.paymentMethod === "paystack" && candidate.status !== "cancelled") {
      try {
        await refreshOrderPayments(candidate._id);
      } catch {
        fail(
          "Payment could not be verified. Cancellation is blocked until payment is checked.",
          409,
        );
      }
    }
  }
  const result = await runInTransaction(async (session) => {
    const order = await Order.findById(req.params.id).select("+handoffOtpVersion").session(session);
    if (!order) fail("Order not found.", 404);

    const previousStatus = order.status;
    const nextStatus = status ?? previousStatus;

    if (
      nextStatus === "cancelled" &&
      nextStatus !== previousStatus &&
      order.paymentMethod === "paystack"
    ) {
      const attempts = await Payment.find({ order: order._id, provider: "paystack" }).session(
        session,
      );
      if (
        order.paymentReviewRequired ||
        ["paid", "refunded"].includes(order.paymentStatus) ||
        !mayReleaseStock(attempts) ||
        (order.paymentAttemptRef &&
          !attempts.some((p) => p.paystackRef === order.paymentAttemptRef))
      )
        fail(
          "Online payment may have been received. Resolve the payment before cancelling this order.",
          409,
        );
    }
    if (nextStatus !== previousStatus && !adminStatusOptions(order).includes(nextStatus)) {
      fail(
        "This status change is not allowed for the order's fulfilment method, payment or current stage.",
        409,
      );
    }
    if (nextStatus !== previousStatus && order.deliveryMethod === "thirdparty") {
      if (
        nextStatus === "on_the_way" &&
        (!(trackingCode ?? order.trackingCode ?? "").trim() ||
          !(logisticsProvider ?? order.logisticsProvider ?? "").trim())
      )
        fail("Record the external logistics provider and tracking reference before dispatch.", 409);
      if (
        nextStatus === "delivered" &&
        (!(deliveryEvidence ?? order.deliveryEvidence ?? "").trim() ||
          !(trackingCode ?? order.trackingCode ?? "").trim() ||
          !(logisticsProvider ?? order.logisticsProvider ?? "").trim())
      )
        fail(
          "Record the provider, tracking reference and delivery confirmation evidence before completing this shipment.",
          409,
        );
    }
    // Repair only an explicitly selected legacy delivery status. Invalidate any
    // pickup code incorrectly generated for it; the courier will issue a new code at dispatch.
    const repairingDelivery = nextStatus === "ready_for_delivery" && canRepairDeliveryStatus(order);
    if (repairingDelivery) {
      order.handoffOtpVersion = undefined;
      order.handoffOtpGeneratedAt = undefined;
      order.handoffOtpExpiresAt = undefined;
      order.handoffOtpAttemptCount = 0;
    }

    const changes = [];
    if (nextStatus !== previousStatus) {
      changes.push({ field: "Status", from: previousStatus, to: nextStatus });
    }
    if (repairingDelivery)
      changes.push({
        field: "Legacy pickup code",
        from: "Previous pickup state",
        to: "Invalidated",
      });

    for (const [field, label, value] of [
      ["logisticsProvider", "Logistics provider", logisticsProvider],
      ["deliveryEvidence", "Delivery evidence", deliveryEvidence],
    ]) {
      if (value === undefined || value.trim() === (order[field] || "")) continue;
      if (
        order.deliveryMethod !== "thirdparty" ||
        ["delivered", "picked_up", "cancelled", "refunded"].includes(previousStatus)
      )
        fail("External shipment details can only be changed for active third-party orders.", 409);
      if (field === "deliveryEvidence" && nextStatus !== "delivered")
        fail("Record delivery evidence when confirming external delivery.", 409);
      order[field] = value.trim();
      changes.push({ field: label, from: "Previous record", to: "Updated" });
    }
    if (
      order.deliveryMethod === "thirdparty" &&
      previousStatus === "on_the_way" &&
      nextStatus === "delivered"
    )
      order.externalDeliveredBy = req.user._id;
    if (trackingCode !== undefined) {
      const normalizedTrackingCode = trackingCode.trim();
      if (normalizedTrackingCode !== (order.trackingCode || "")) {
        if (
          order.deliveryMethod !== "thirdparty" ||
          ["delivered", "picked_up", "cancelled", "refunded"].includes(previousStatus)
        )
          fail("Tracking changes are only available for active third-party shipments.", 409);
        changes.push({
          field: "Tracking code",
          from: order.trackingCode || "-",
          to: normalizedTrackingCode || "-",
        });
        order.trackingCode = normalizedTrackingCode;
      }
    }

    if (nextStatus === "cancelled" && nextStatus !== previousStatus && !order.stockRestoredAt) {
      for (const item of order.items) {
        const productId = item.product?._id || item.product;
        const product = await Product.findById(productId).session(session);
        if (!product) {
          fail(
            `Cannot restore stock: product for order item "${item.name}" no longer exists.`,
            409,
          );
        }

        await restoreStockAllocations(productId, item.stockAllocations || [], session, {
          quantity: item.quantity,
          reason: `Stock released after cancellation of order ${order.orderNumber}`,
          performedBy: req.user._id,
          referenceId: order._id,
          referenceLabel: order.orderNumber,
          fallbackUnitCost:
            Number.isSafeInteger(product.costPrice) && product.costPrice >= 0
              ? product.costPrice
              : null,
        });
      }

      order.stockRestoredAt = new Date();
      changes.push({
        field: "Inventory reservation",
        from: "Reserved",
        to: "Released",
      });
    }

    if (
      nextStatus === "cancelled" &&
      nextStatus !== previousStatus &&
      order.coupon &&
      order.couponRedeemedAt
    ) {
      await Coupon.updateOne(
        { _id: order.coupon, usedCount: { $gt: 0 } },
        { $inc: { usedCount: -1 } },
        { session },
      );
      order.couponRedeemedAt = null;
    }

    const salesUpdate = await syncOrderProductSales(order, nextStatus, session);
    if (salesUpdate === "counted") {
      changes.push({
        field: "Product sales",
        from: "Not counted",
        to: "Counted",
      });
    } else if (salesUpdate === "reversed") {
      changes.push({ field: "Product sales", from: "Counted", to: "Reversed" });
    }

    const firstCompletion = COMPLETED_STATUSES.includes(nextStatus) && !order.completedAt;
    const reviewItems = firstCompletion ? await getUnreviewedOrderItems(order, { session }) : [];

    if (firstCompletion) {
      await scheduleReviewReminders(order, reviewItems, { session });
    }

    if (nextStatus === "refunded") {
      order.nextReviewReminderAt = null;
      order.reviewReminderStoppedAt ||= new Date();
      order.reviewReminderProcessingAt = null;
    }

    if (
      nextStatus === "cancelled" &&
      order.paymentMethod === "paystack" &&
      nextStatus !== previousStatus
    )
      order.paymentStatus = "failed";
    order.status = nextStatus;
    let handoffOtpIssued = false;
    if (
      nextStatus !== previousStatus &&
      status === "ready_for_pickup" &&
      nextStatus === "ready_for_pickup" &&
      order.deliveryMethod === "pickup"
    ) {
      if (!canReissuePickupCode(order)) fail("This order is not eligible for a pickup code.", 409);
      const hadActiveCode = Boolean(order.handoffOtpVersion);
      const previousExpiry = order.handoffOtpExpiresAt;
      const otpSetting = await Setting.findOne({ key: "handoff_otp_expiry_minutes" })
        .session(session)
        .lean();
      issueHandoffOtp(order, Math.max(15, Number(otpSetting?.value) || 240));
      handoffOtpIssued = true;
      changes.push({
        field: "Pickup handoff code",
        from: hadActiveCode ? "Previous code" : "Not issued",
        to: hadActiveCode ? "Reissued" : "Issued",
      });
      changes.push({
        field: "Code expiry",
        from: previousExpiry || "Not set",
        to: order.handoffOtpExpiresAt,
      });
    }
    if (changes.length || handoffOtpIssued || firstCompletion) await order.save({ session });

    if (nextStatus !== previousStatus) {
      await createOrderStatusNotification(order, nextStatus, {
        session,
        reviewItems,
        includeReviewInvitation: firstCompletion && reviewItems.length > 0,
      });
    }

    return { order, changes, previousStatus, nextStatus };
  });

  if (result.changes.length) {
    const orderNumber = result.order.orderNumber;
    const descriptions = result.changes
      .map((change) => {
        if (change.field === "Status" && change.to === "cancelled") {
          return `cancelled order #${orderNumber} and released its reserved stock`;
        }
        if (change.field === "Status") {
          return `changed order #${orderNumber} status from ${change.from} to ${change.to}`;
        }
        if (change.field === "Tracking code") {
          return `updated the tracking code for order #${orderNumber} from "${change.from}" to "${change.to}"`;
        }
        if (change.field === "Product sales") {
          return change.to === "Counted"
            ? `counted fulfilled quantities from order #${orderNumber} in product sales`
            : `reversed product sales quantities for refunded order #${orderNumber}`;
        }
        if (change.field === "Pickup handoff code") {
          return `${change.to === "Reissued" ? "reissued" : "issued"} the pickup handoff code for order #${orderNumber}`;
        }
        if (change.field === "Code expiry") return null;
        if (["Logistics provider", "Delivery evidence"].includes(change.field))
          return `updated ${change.field.toLowerCase()} for order #${orderNumber}`;
        if (change.field === "Legacy pickup code")
          return `invalidated the incorrect pickup code for delivery order #${orderNumber}`;
        return `released inventory reserved for order #${orderNumber}`;
      })
      .filter(Boolean);

    const statusChanged = result.nextStatus !== result.previousStatus;
    recordActivity(req, {
      action: result.nextStatus === "cancelled" ? "order.cancelled" : "order.updated",
      entity: "order",
      entityId: result.order._id,
      entityName: `Order #${orderNumber}`,
      actionType: statusChanged ? "status_toggle" : "update",
      changes: result.changes,
      description: descriptions.join("; "),
    });
  }

  res.json({
    success: true,
    data: { ...result.order.toJSON(), fulfilmentActions: adminFulfilmentActions(result.order) },
  });
});

// @DESCRIPTION List all orders for admin fulfilment.
// @ROUTE       GET /api/v1/orders/all
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const getAllOrders = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req, 20);
  const { status, search, deliveryMethod, paymentStatus, courierAssignment } = req.query;
  const query = {};

  if (status) {
    if (!ORDER_STATUSES.includes(status)) fail("Invalid order status.");
    query.status = status;
  }

  if (deliveryMethod) {
    if (!DELIVERY_METHODS.includes(deliveryMethod)) fail("Invalid fulfilment filter.");
    query.deliveryMethod = deliveryMethod;
  }
  if (paymentStatus) {
    if (paymentStatus === "review") query.paymentReviewRequired = true;
    else if (
      ["unpaid", "pending", "paid", "failed", "collected", "reconciled", "refunded"].includes(
        paymentStatus,
      )
    )
      query.paymentStatus = paymentStatus;
    else fail("Invalid payment status filter.");
  }
  if (courierAssignment) {
    if (!["assigned", "unassigned"].includes(courierAssignment)) fail("Invalid courier filter.");
    if (deliveryMethod && deliveryMethod !== "own")
      fail("Courier filters apply only to own-fleet delivery.");
    query.deliveryMethod = "own";
    query.assignedCourier = courierAssignment === "assigned" ? { $ne: null } : null;
  }
  if (search !== undefined) {
    if (typeof search !== "string") fail("Search must be a string.");
    const value = search.trim();
    if (value) {
      const regex = new RegExp(escapeRegex(value), "i");
      query.$or = [
        { orderNumber: regex },
        { "shippingAddress.name": regex },
        { guestName: regex },
        { guestEmail: regex },
      ];
    }
  }

  const [orders, total] = await Promise.all([
    populateOrder(Order.find(query).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit)),
    Order.countDocuments(query),
  ]);

  res.json({
    success: true,
    data: orders.map((order) => ({
      ...order.toJSON(),
      fulfilmentActions: adminFulfilmentActions(order),
    })),
    meta: { page, limit, total },
  });
});

export {
  createOrder,
  getCheckoutAttempt,
  closeCheckout,
  getMyOrders,
  getOrderById,
  updateOrderStatus,
  getAllOrders,
};
