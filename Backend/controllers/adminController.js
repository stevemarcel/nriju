import asyncHandler from "express-async-handler";
import mongoose from "mongoose";
import Payment from "../models/Payment.js";
import PaymentReceipt from "../models/PaymentReceipt.js";
import AccountRecoveryRequest from "../models/AccountRecoveryRequest.js";
import { REVIEW_STATUSES } from "../utils/accountRecoveryPolicy.js";
import { transition } from "../services/accountRecoveryService.js";
import Order from "../models/Order.js";
import Product from "../models/Product.js";
import PickupLocation from "../models/PickupLocation.js";
import User from "../models/User.js";
import Review from "../models/Review.js";
import ActivityLog from "../models/ActivityLog.js";
import Coupon from "../models/Coupon.js";
import Inventory from "../models/Inventory.js";
import {
  uploadAvatarToCloudinary,
  deleteFromCloudinary,
  downloadAvatarFromCloudinary,
} from "../utils/cloudinaryUtils.js";
import { buildAddressChanges, setUserActivity } from "../utils/userActivity.js";
import { skipActivityLog } from "../utils/activityUtils.js";
import { assertCanManageUser, assertUserUpdateAllowed } from "../utils/adminUserPolicy.js";
import { withAuthorizedUserMutation } from "../services/adminUserMutation.js";
import { LOW_STOCK_THRESHOLD } from "../utils/inventoryConstants.js";

// * Allowed account roles.
const USER_ROLES = ["customer", "courier", "pickupStaff", "admin", "superAdmin"];
// * Fields accepted by administrative user updates.
const USER_UPDATE_FIELDS = [
  "name",
  "email",
  "phone",
  "role",
  "isActive",
  "isVerified",
  "addresses",
  "pickupLocationIds",
];

// * Human-readable account role labels.
const ROLE_LABELS = {
  customer: "Customer",
  courier: "Courier",
  pickupStaff: "Pickup Staff",
  admin: "Admin",
  superAdmin: "Super Admin",
};

// ? Calculate percentage change against the previous period.
const percentageChange = (current, previous) => {
  if (previous === 0) return current > 0 ? 100 : 0;
  return Number((((current - previous) / previous) * 100).toFixed(1));
};

// * Field labels for activity changes.
const USER_FIELD_LABELS = {
  name: "Name",
  email: "Email",
  phone: "Phone",
  role: "Role",
  isActive: "Account status",
  isVerified: "Email verification",
};

// * Address fields accepted by the update workflow.
const ADDRESS_FIELDS = [
  "_id",
  "label",
  "name",
  "phone",
  "line1",
  "line2",
  "city",
  "state",
  "isDefault",
];

// ? Escape literal search text for a regular expression.
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ? Validate and calculate pagination parameters.
const getPagination = (req, res, defaultLimit = 20) => {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? defaultLimit);

  if (!Number.isInteger(page) || page < 1) {
    res.status(400);
    throw new Error("Page must be a positive integer.");
  }

  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    res.status(400);
    throw new Error("Limit must be an integer between 1 and 100.");
  }

  return { page, limit, skip: (page - 1) * limit };
};

// ? Project a user into the administrative response.
const getPublicUser = (user) => {
  const result = user.toObject ? user.toObject() : { ...user };
  result.googleLinked = Boolean(result.googleId);
  // ! A legacy Google account may contain a generated password hash.
  result.hasPassword =
    result.passwordConfigured === true
      ? true
      : result.passwordConfigured === false
        ? false
        : result.googleLinked
          ? null
          : true;
  delete result.googleId;
  delete result.password;
  delete result.staffAuthenticator;
  delete result.staffAuthenticatorLegacyBlocked;
  delete result.staffVerificationSerial;
  delete result.passwordConfigured;
  return result;
};

// ? Validate and normalize submitted address records.
const sanitizeAddresses = (addresses, res) => {
  if (!Array.isArray(addresses)) {
    res.status(400);
    throw new Error("Addresses must be an array.");
  }

  const sanitized = addresses.map((address) => {
    if (!address || typeof address !== "object" || Array.isArray(address)) {
      res.status(400);
      throw new Error("Each address must be a valid object.");
    }

    const cleanAddress = {};

    for (const field of ADDRESS_FIELDS) {
      if (address[field] !== undefined) {
        cleanAddress[field] = address[field];
      }
    }

    if (cleanAddress.isDefault !== undefined && typeof cleanAddress.isDefault !== "boolean") {
      res.status(400);
      throw new Error("Address default status must be a boolean.");
    }

    return cleanAddress;
  });

  const defaultCount = sanitized.filter((address) => address.isDefault === true).length;

  if (defaultCount > 1) {
    res.status(400);
    throw new Error("Only one shipping address can be set as default.");
  }

  return sanitized;
};

// @DESCRIPTION Get high-level stats for the admin dashboard
// @ROUTE       GET /api/v1/admin/stats
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const getStats = asyncHandler(async (_req, res) => {
  const now = new Date();
  const currentPeriodStart = new Date(now);
  currentPeriodStart.setUTCDate(currentPeriodStart.getUTCDate() - 29);
  currentPeriodStart.setTime(currentPeriodStart.getTime() + 3_600_000);
  currentPeriodStart.setUTCHours(0, 0, 0, 0);
  currentPeriodStart.setTime(currentPeriodStart.getTime() - 3_600_000);

  const previousPeriodStart = new Date(currentPeriodStart);
  previousPeriodStart.setUTCDate(previousPeriodStart.getUTCDate() - 30);

  // Count each verified primary collection once. Prefer immutable receipts; legacy orders
  // qualify only when their payment record independently matches the order and amount.
  const receiptPipeline = [
    {
      $lookup: {
        from: Payment.collection.name,
        localField: "payment",
        foreignField: "_id",
        as: "payment",
      },
    },
    { $unwind: "$payment" },
    {
      $set: {
        collectedAt: {
          $convert: { input: "$snapshot.paidAt", to: "date", onError: null, onNull: null },
        },
      },
    },
    { $match: { collectedAt: { $type: "date" }, "snapshot.total": { $type: "number" } } },
    {
      $unionWith: {
        coll: Payment.collection.name,
        pipeline: [
          {
            $match: {
              paidAt: { $type: "date" },
              status: { $in: ["success", "collected", "reconciled", "refunded"] },
            },
          },
          {
            $lookup: {
              from: PaymentReceipt.collection.name,
              localField: "order",
              foreignField: "order",
              as: "receipt",
            },
          },
          { $match: { "receipt.0": { $exists: false } } },
          {
            $lookup: {
              from: Order.collection.name,
              localField: "order",
              foreignField: "_id",
              as: "orderDoc",
            },
          },
          { $unwind: "$orderDoc" },
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$amount", "$orderDoc.total"] },
                  {
                    $or: [
                      {
                        $and: [
                          { $eq: ["$provider", "paystack"] },
                          { $eq: ["$orderDoc.paymentMethod", "paystack"] },
                          { $in: ["$status", ["success", "refunded"]] },
                          { $in: ["$orderDoc.paymentStatus", ["paid", "refunded"]] },
                          { $eq: ["$paystackRef", "$orderDoc.paymentRef"] },
                          { $eq: [{ $type: "$paystackRef" }, "string"] },
                          { $ne: ["$paystackRef", ""] },
                          {
                            $or: [
                              {
                                $and: [
                                  { $eq: [{ $ifNull: ["$chargedAmount", null] }, null] },
                                  { $eq: [{ $ifNull: ["$customerFee", null] }, null] },
                                ],
                              },
                              {
                                $and: [
                                  { $isNumber: "$chargedAmount" },
                                  { $isNumber: "$customerFee" },
                                  { $gte: ["$customerFee", 0] },
                                  {
                                    $eq: [
                                      { $subtract: ["$chargedAmount", "$customerFee"] },
                                      "$amount",
                                    ],
                                  },
                                ],
                              },
                            ],
                          },
                        ],
                      },
                      {
                        $and: [
                          { $eq: ["$provider", "offline"] },
                          {
                            $in: ["$orderDoc.paymentMethod", ["pay_on_delivery", "pay_at_pickup"]],
                          },
                          { $in: ["$status", ["collected", "reconciled", "refunded"]] },
                          {
                            $in: [
                              "$orderDoc.paymentStatus",
                              ["collected", "reconciled", "refunded"],
                            ],
                          },
                          { $eq: ["$collectedAmount", "$amount"] },
                          { $in: ["$channel", ["cash", "pos", "transfer"]] },
                        ],
                      },
                    ],
                  },
                ],
              },
            },
          },
          { $sort: { paidAt: 1, _id: 1 } },
          { $group: { _id: "$order", payment: { $first: "$$ROOT" } } },
          {
            $project: {
              payment: 1,
              collectedAt: "$payment.paidAt",
              snapshot: {
                total: "$payment.amount",
                testMode: {
                  $or: [
                    { $eq: ["$payment.gatewayDomain", "test"] },
                    { $eq: ["$payment.metadata.domain", "test"] },
                  ],
                },
              },
            },
          },
        ],
      },
    },
  ];
  const activeCouponFilter = {
    isActive: true,
    expiryDate: { $gte: now },
    $or: [{ usageLimit: null }, { $expr: { $lt: ["$usedCount", "$usageLimit"] } }],
  };

  const [
    totalOrders,
    totalProducts,
    activeProducts,
    totalUsers,
    pendingReviews,
    recentOrders,
    revenueAgg,
    currentPeriodAgg,
    previousPeriodAgg,
    salesOverview,
    stockValueAgg,
    lowStock,
    lowStockProducts,
    recentActivity,
    userRoleCounts,
    totalCoupons,
    activeCoupons,
    totalReviews,
    reviewSummary,
  ] = await Promise.all([
    Order.countDocuments(),
    Product.countDocuments(),
    Product.countDocuments({ isActive: true }),
    User.countDocuments({ role: "customer" }),
    Review.countDocuments({ status: "pending" }),
    Order.find().sort("-createdAt").limit(5).populate("user", "name email"),
    PaymentReceipt.aggregate([
      ...receiptPipeline,
      { $group: { _id: null, total: { $sum: "$snapshot.total" } } },
    ]),
    PaymentReceipt.aggregate([
      ...receiptPipeline,
      { $match: { collectedAt: { $gte: currentPeriodStart } } },
      { $group: { _id: null, revenue: { $sum: "$snapshot.total" }, orders: { $sum: 1 } } },
    ]),
    PaymentReceipt.aggregate([
      ...receiptPipeline,
      { $match: { collectedAt: { $gte: previousPeriodStart, $lt: currentPeriodStart } } },
      { $group: { _id: null, revenue: { $sum: "$snapshot.total" }, orders: { $sum: 1 } } },
    ]),
    PaymentReceipt.aggregate([
      ...receiptPipeline,
      { $match: { collectedAt: { $gte: currentPeriodStart } } },
      {
        $group: {
          _id: {
            $dateToString: { format: "%Y-%m-%d", date: "$collectedAt", timezone: "Africa/Lagos" },
          },
          revenue: { $sum: "$snapshot.total" },
          orders: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Inventory.aggregate([
      { $match: { isActive: true, quantity: { $gt: 0 } } },
      {
        $lookup: {
          from: Product.collection.name,
          localField: "product",
          foreignField: "_id",
          as: "productDoc",
        },
      },
      { $unwind: "$productDoc" },
      {
        $addFields: {
          effectiveUnitCost: {
            $cond: [{ $ne: ["$unitCost", null] }, "$unitCost", "$productDoc.costPrice"],
          },
        },
      },
      {
        $group: {
          _id: null,
          total: {
            $sum: {
              $cond: [
                { $ne: ["$effectiveUnitCost", null] },
                { $multiply: ["$quantity", "$effectiveUnitCost"] },
                0,
              ],
            },
          },
        },
      },
    ]),
    Product.countDocuments({
      isActive: true,
      stock: { $gt: 0, $lte: LOW_STOCK_THRESHOLD },
    }),
    Product.find({
      isActive: true,
      stock: { $gt: 0, $lte: LOW_STOCK_THRESHOLD },
    })
      .select("name stock unit images")
      .sort({ stock: 1, name: 1 })
      .limit(5),
    ActivityLog.find().sort({ createdAt: -1 }).limit(5).populate("user", "name role"),
    User.aggregate([{ $group: { _id: "$role", count: { $sum: 1 } } }]),
    Coupon.countDocuments(),
    Coupon.countDocuments(activeCouponFilter),
    Review.countDocuments(),
    Review.aggregate([
      { $match: { status: "approved" } },
      {
        $group: {
          _id: null,
          averageRating: { $avg: "$rating" },
          approved: { $sum: 1 },
        },
      },
    ]),
  ]);

  const [booked, outstanding, collections, refunds] = await Promise.all([
    Order.aggregate([
      { $match: { status: { $nin: ["pending", "cancelled", "refunded"] } } },
      { $group: { _id: null, total: { $sum: "$total" } } },
    ]),
    Order.aggregate([
      {
        $match: {
          status: { $nin: ["pending", "cancelled", "refunded"] },
          paymentStatus: "unpaid",
          paymentMethod: { $in: ["pay_on_delivery", "pay_at_pickup"] },
        },
      },
      { $group: { _id: null, total: { $sum: "$total" } } },
    ]),
    PaymentReceipt.aggregate([
      ...receiptPipeline,
      {
        $group: {
          _id: {
            provider: "$payment.provider",
            domain: {
              $cond: [
                "$snapshot.testMode",
                "test",
                { $ifNull: ["$payment.gatewayDomain", "unknown"] },
              ],
            },
          },
          orderAmount: { $sum: "$snapshot.total" },
          gatewayFees: { $sum: "$payment.gatewayFee" },
          customerFees: { $sum: "$payment.customerFee" },
          reconciledOffline: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$payment.provider", "offline"] },
                    { $eq: ["$payment.reconciliationStatus", "reconciled"] },
                  ],
                },
                "$payment.collectedAmount",
                0,
              ],
            },
          },
        },
      },
    ]),
    Payment.aggregate([
      { $match: { "refund.state": "processed" } },
      {
        $group: {
          _id: { domain: "$refund.domain", kind: "$refund.kind" },
          amount: { $sum: "$refund.amount" },
        },
      },
    ]),
  ]);
  const currentPeriod = currentPeriodAgg[0] || { revenue: 0, orders: 0 };
  const previousPeriod = previousPeriodAgg[0] || { revenue: 0, orders: 0 };
  const usersByRole = Object.fromEntries(userRoleCounts.map(({ _id, count }) => [_id, count]));

  res.json({
    success: true,
    data: {
      counts: {
        orders: totalOrders,
        products: totalProducts,
        activeProducts,
        customers: totalUsers,
        pendingReviews,
        lowStock,
      },
      // * Revenue is expressed in integer kobo.
      revenue: revenueAgg[0]?.total ?? 0,
      financial: {
        bookedOrderValue: booked[0]?.total ?? 0,
        outstandingOffline: outstanding[0]?.total ?? 0,
        collections,
        processedRefunds: refunds,
      },
      recentOrders,
      salesOverview: salesOverview.map(({ _id, revenue, orders }) => ({
        date: _id,
        revenue,
        orders,
      })),
      period: {
        revenue: currentPeriod.revenue,
        orders: currentPeriod.orders,
        revenueChange: percentageChange(currentPeriod.revenue, previousPeriod.revenue),
        ordersChange: percentageChange(currentPeriod.orders, previousPeriod.orders),
      },
      inventory: {
        stockValue: stockValueAgg[0]?.total ?? 0,
        lowStockProducts,
      },
      recentActivity,
      usersByRole: {
        customers: usersByRole.customer || 0,
        couriers: usersByRole.courier || 0,
        pickupStaff: usersByRole.pickupStaff || 0,
        admins: usersByRole.admin || 0,
        superAdmins: usersByRole.superAdmin || 0,
      },
      coupons: { active: activeCoupons, total: totalCoupons },
      reviews: {
        averageRating: Number((reviewSummary[0]?.averageRating || 0).toFixed(1)),
        approved: reviewSummary[0]?.approved || 0,
        total: totalReviews,
      },
    },
  });
});

// @DESCRIPTION List all users with filtering (admin)
// @ROUTE       GET /api/v1/admin/users
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const getUsers = asyncHandler(async (req, res) => {
  const { role, roles, isActive, search, authentication } = req.query;
  const { page, limit, skip } = getPagination(req, res, 20);
  const query = {};

  // Supports multiple roles (?roles=admin,superAdmin) and the legacy
  // single-role parameter (?role=admin).
  let selectedRoles = [];

  if (roles !== undefined) {
    if (typeof roles !== "string") {
      res.status(400);
      throw new Error("The roles filter must be a comma-separated string.");
    }
    selectedRoles = roles
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
  } else if (role !== undefined && role !== "") {
    if (typeof role !== "string") {
      res.status(400);
      throw new Error("The role filter must be a string.");
    }
    selectedRoles = [role];
  }

  const invalidRoles = selectedRoles.filter((value) => !USER_ROLES.includes(value));
  if (invalidRoles.length) {
    res.status(400);
    throw new Error(`Invalid role filter: ${invalidRoles.join(", ")}.`);
  }

  if (selectedRoles.length) {
    query.role = { $in: [...new Set(selectedRoles)] };
  }

  if (isActive !== undefined) {
    if (isActive !== "true" && isActive !== "false") {
      res.status(400);
      throw new Error("isActive must be either true or false.");
    }
    query.isActive = isActive === "true";
  }

  if (search !== undefined) {
    if (typeof search !== "string") {
      res.status(400);
      throw new Error("Search must be a string.");
    }

    const trimmedSearch = search.trim();
    if (trimmedSearch) {
      const safeSearch = new RegExp(escapeRegex(trimmedSearch), "i");
      query.$or = [{ name: safeSearch }, { email: safeSearch }];
    }
  }

  // * Authentication filters apply before pagination and preserve the search condition.
  const googleFilter = { googleId: { $type: "string", $ne: "" } };
  if (authentication !== undefined && authentication !== "") {
    if (authentication === "google") {
      Object.assign(query, googleFilter);
    } else if (authentication === "password") {
      query.$nor = [googleFilter];
      query.passwordConfigured = { $ne: false };
    } else if (authentication === "both") {
      Object.assign(query, googleFilter);
      query.passwordConfigured = true;
    } else {
      res.status(400);
      throw new Error("Invalid authentication filter.");
    }
  }

  const [users, total] = await Promise.all([
    User.find(query)
      .select("-password +passwordConfigured")
      .sort("-createdAt")
      .skip(skip)
      .limit(limit),
    User.countDocuments(query),
  ]);

  res.json({
    success: true,
    data: users.map(getPublicUser),
    meta: { page, limit, total },
  });
});

// @DESCRIPTION Get a single user by id with full profile data (admin)
// @ROUTE       GET /api/v1/admin/users/:id
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const getUser = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    res.status(400);
    throw new Error("Invalid user ID.");
  }

  const user = await User.findById(req.params.id).select("-password +passwordConfigured");

  if (!user) {
    res.status(404);
    throw new Error("User not found.");
  }

  res.json({ success: true, data: getPublicUser(user) });
});

// @DESCRIPTION Update user profile, role, account status, verification and addresses
// @ROUTE       PATCH /api/v1/admin/users/:id
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const updateUser = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    res.status(400);
    throw new Error("Invalid user ID.");
  }

  const { user, changes } = await withAuthorizedUserMutation(
    req.user,
    req.params.id,
    async (user, session) => {
      const updates = {};
      for (const field of USER_UPDATE_FIELDS) {
        if (req.body[field] !== undefined) updates[field] = req.body[field];
      }

      // Account identity may only change through the verified customer workflow.
      if (
        updates.email !== undefined &&
        (typeof updates.email !== "string" || updates.email.trim().toLowerCase() !== user.email)
      ) {
        res.status(400);
        throw new Error(
          "Email changes require confirmation of both inboxes in the customer's account.",
        );
      }
      delete updates.email;
      if (updates.isVerified === true && !user.isVerified) {
        res.status(400);
        throw new Error(
          "Only the account owner can verify their email using the verification flow.",
        );
      }
      if (
        (updates.isVerified === false && user.isVerified) ||
        (updates.isActive === false && user.isActive)
      )
        user.$inc("sessionVersion", 1);

      if (updates.role !== undefined && !USER_ROLES.includes(updates.role)) {
        res.status(400);
        throw new Error("Invalid user role.");
      }

      for (const field of ["isActive", "isVerified"]) {
        if (updates[field] !== undefined && typeof updates[field] !== "boolean") {
          res.status(400);
          throw new Error(`${field} must be a boolean.`);
        }
      }

      assertUserUpdateAllowed(req.user, user, updates);

      if (updates.addresses !== undefined) {
        updates.addresses = sanitizeAddresses(updates.addresses, res);
      }

      const resultingRole = updates.role ?? user.role;
      if (updates.pickupLocationIds !== undefined) {
        if (
          !Array.isArray(updates.pickupLocationIds) ||
          updates.pickupLocationIds.some(
            (id) => typeof id !== "string" || !mongoose.isValidObjectId(id),
          )
        ) {
          res.status(400);
          throw new Error("Invalid pickup location assignments.");
        }
        updates.pickupLocationIds = [
          ...new Set(
            updates.pickupLocationIds.map((id) => String(new mongoose.Types.ObjectId(id))),
          ),
        ];
        if (resultingRole !== "pickupStaff" && updates.pickupLocationIds.length) {
          res.status(400);
          throw new Error("Only pickup staff can be assigned pickup locations.");
        }
        if (
          (await PickupLocation.countDocuments({ _id: { $in: updates.pickupLocationIds } }).session(
            session,
          )) !== updates.pickupLocationIds.length
        ) {
          res.status(400);
          throw new Error("One or more pickup locations do not exist.");
        }
      }
      if (resultingRole !== "pickupStaff") updates.pickupLocationIds = [];
      const previous = user.toObject({ depopulate: true });
      const losingAccess =
        updates.isActive === false ||
        updates.isVerified === false ||
        resultingRole !== previous.role;
      if (previous.role === "courier" && losingAccess) {
        if (
          await Order.exists({
            assignedCourier: user._id,
            status: { $nin: ["delivered", "picked_up", "cancelled", "refunded"] },
          }).session(session)
        ) {
          res.status(409);
          throw new Error("Reassign outstanding courier orders before removing staff access.");
        }
      }
      if (previous.role === "pickupStaff") {
        const retained = new Set(
          losingAccess
            ? []
            : (updates.pickupLocationIds ?? previous.pickupLocationIds ?? []).map(String),
        );
        for (const location of previous.pickupLocationIds || []) {
          if (retained.has(String(location))) continue;
          // Serialize coverage changes at the location, including concurrent removals.
          await PickupLocation.updateOne(
            { _id: location },
            { $inc: { coverageRevision: 1 } },
            { session, timestamps: false },
          );
          const other = await User.exists({
            _id: { $ne: user._id },
            role: "pickupStaff",
            isActive: true,
            isVerified: true,
            pickupLocationIds: location,
          }).session(session);
          if (
            !other &&
            (await Order.exists({
              "pickupLocation.location": location,
              status: { $nin: ["delivered", "picked_up", "cancelled", "refunded"] },
            }).session(session))
          ) {
            res.status(409);
            throw new Error(
              "Assign another verified pickup staff member before removing coverage for outstanding orders.",
            );
          }
        }
      }
      if (previous.role === "admin" && losingAccess) {
        // Reopen unfinished reviews without carrying over an old recommendation.
        const requests = await AccountRecoveryRequest.find({
          reviewer: user._id,
          status: { $in: [...REVIEW_STATUSES, "awaiting_approval"] },
        }).session(session);
        for (const record of requests) {
          record.reviewer = undefined;
          record.reviewNote = undefined;
          await transition(
            record,
            record.status === "awaiting_customer_response" ? record.status : "pending_review",
            "review_released",
            req.user._id,
            session,
          );
        }
      }

      // Assign first so Mongoose casts address subdocuments and creates their _ids.
      Object.assign(user, updates);
      if (previous.role !== user.role) user.$inc("sessionVersion", 1);
      if (
        previous.role !== user.role &&
        [previous.role, user.role].some((role) => role === "admin" || role === "superAdmin")
      ) {
        user.staffAuthenticatorReady = false;
        user.staffAuthenticator = null;
        user.staffAuthenticatorLegacyBlocked = true;
      }

      const changes = [];

      for (const field of ["name", "email", "phone", "role", "isActive", "isVerified"]) {
        if (updates[field] === undefined) continue;

        const before = previous[field] ?? null;
        const after = user[field] ?? null;
        if (String(before) === String(after)) continue;

        let from = before;
        let to = after;

        if (field === "role") {
          from = ROLE_LABELS[before] || before || "-";
          to = ROLE_LABELS[after] || after || "-";
        } else if (field === "isActive") {
          from = before ? "Active" : "Inactive";
          to = after ? "Active" : "Inactive";
        } else if (field === "isVerified") {
          from = before ? "Verified" : "Unverified";
          to = after ? "Verified" : "Unverified";
        } else {
          from = String(before ?? "-");
          to = String(after ?? "-");
        }

        changes.push({ field: USER_FIELD_LABELS[field], from, to });
      }

      if (updates.addresses !== undefined) {
        changes.push(...buildAddressChanges(previous.addresses || [], user.addresses || []));
      }

      if (updates.pickupLocationIds !== undefined) {
        const before = (previous.pickupLocationIds || []).map(String).sort();
        const after = (user.pickupLocationIds || []).map(String).sort();
        if (JSON.stringify(before) !== JSON.stringify(after)) {
          const locations = await PickupLocation.find({ _id: { $in: [...before, ...after] } })
            .select("name code")
            .session(session)
            .lean();
          const names = new Map(
            locations.map((loc) => [String(loc._id), `${loc.name} (${loc.code})`]),
          );
          changes.push({
            field: "Pickup locations",
            from: before.map((id) => names.get(id) || id).join(", ") || "None",
            to: after.map((id) => names.get(id) || id).join(", ") || "None",
          });
        }
      }
      // Save even when unchanged so schema validation and existing save hooks remain consistent.
      await user.save({ session });
      return { user, changes };
    },
  );

  if (changes.length) {
    let actionType = "update";

    if (changes.length === 1 && changes[0].field === "Role") {
      actionType = "role_change";
    } else if (changes.length === 1 && changes[0].field === "Account status") {
      actionType = "status_toggle";
    }

    setUserActivity({ req, user, actionType, changes });
  } else {
    skipActivityLog(req);
  }

  res.json({ success: true, data: getPublicUser(user) });
});

// @DESCRIPTION Return the target user's avatar source bytes through this API origin
// @ROUTE       GET /api/v1/admin/users/:id/avatar/source
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const getUserAvatarSource = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    res.status(400);
    throw new Error("Invalid user ID.");
  }

  const user = await User.findById(req.params.id).select("avatarPublicId");

  if (!user) {
    res.status(404);
    throw new Error("User not found.");
  }

  if (!user.avatarPublicId) {
    res.status(404);
    throw new Error("No profile picture has been saved.");
  }

  try {
    const { buffer, contentType } = await downloadAvatarFromCloudinary(user.avatarPublicId);

    res.set({
      "Content-Type": contentType,
      "Content-Length": String(buffer.length),
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    });

    return res.status(200).send(buffer);
  } catch (error) {
    console.error("Could not load avatar for cropping:", error.message);
    res.status(502);
    throw new Error("Could not load the current profile photo. Please try again.");
  }
});

// @DESCRIPTION Upload (or replace) a user's profile picture
// @ROUTE       POST /api/v1/admin/users/:id/avatar
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const uploadUserAvatar = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    res.status(400);
    throw new Error("Invalid user ID.");
  }

  if (!req.file?.buffer) {
    res.status(400);
    throw new Error("Please select a profile picture to upload.");
  }

  const user = await User.findById(req.params.id).select("-password +passwordConfigured");

  if (!user) {
    res.status(404);
    throw new Error("User not found.");
  }

  assertCanManageUser(req.user, user);

  let previousPublicId;
  let uploadedAvatar;
  let savedUser;

  try {
    uploadedAvatar = await uploadAvatarToCloudinary(req.file.buffer);
    savedUser = await withAuthorizedUserMutation(
      req.user,
      req.params.id,
      async (target, session) => {
        previousPublicId = target.avatarPublicId;
        target.avatar = uploadedAvatar.url;
        target.avatarPublicId = uploadedAvatar.publicId;
        await target.save({ session });
        return target;
      },
    );
  } catch (error) {
    if (uploadedAvatar?.publicId) {
      try {
        await deleteFromCloudinary(uploadedAvatar.publicId);
      } catch (cleanupError) {
        console.error("Could not clean up avatar after failed save:", cleanupError.message);
      }
    }
    throw error;
  }

  // The user now points to the new image. Failure to remove the previous
  // Cloudinary asset should not roll back a successful profile update.
  if (previousPublicId && previousPublicId !== uploadedAvatar.publicId) {
    try {
      await deleteFromCloudinary(previousPublicId);
    } catch (cleanupError) {
      console.error("Could not delete previous avatar:", cleanupError.message);
    }
  }

  setUserActivity({
    req,
    user: savedUser,
    actionType: "update",
    action: "user.avatar_updated",
    changes: [
      {
        field: "Profile photo",
        from: previousPublicId ? "Previous photo" : "No photo",
        to: "New photo",
      },
    ],
  });

  res.json({ success: true, data: getPublicUser(savedUser) });
});

// @DESCRIPTION Delete a user's profile picture
// @ROUTE       DELETE /api/v1/admin/users/:id/avatar
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const deleteUserAvatar = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    res.status(400);
    throw new Error("Invalid user ID.");
  }

  const { user, previousPublicId, changed } = await withAuthorizedUserMutation(
    req.user,
    req.params.id,
    async (user, session) => {
      const previousPublicId = user.avatarPublicId;
      if (!previousPublicId && !user.avatar) return { user, previousPublicId, changed: false };
      user.avatar = "";
      user.avatarPublicId = "";
      await user.save({ session });
      return { user, previousPublicId, changed: true };
    },
  );
  if (!changed) {
    skipActivityLog(req);
    return res.json({ success: true, data: getPublicUser(user) });
  }

  // A Cloudinary cleanup failure can leave an orphaned asset, but it will not
  // leave the user's profile pointing at a deleted image.
  if (previousPublicId) {
    try {
      await deleteFromCloudinary(previousPublicId);
    } catch (cleanupError) {
      console.error("Could not delete avatar from Cloudinary:", cleanupError.message);
    }
  }

  setUserActivity({
    req,
    user,
    actionType: "delete",
    action: "user.avatar_deleted",
    changes: [{ field: "Profile photo", from: "Existing photo", to: "Removed" }],
  });

  res.json({ success: true, data: getPublicUser(user) });
});

// @DESCRIPTION Get full system activity logs (admin)
// @ROUTE       GET /api/v1/admin/activity-logs
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const getActivityLogs = asyncHandler(async (req, res) => {
  const { user, entity, action, actionType } = req.query;
  const { page, limit, skip } = getPagination(req, res, 50);
  const query = {};

  if (user !== undefined && user !== "") {
    if (typeof user !== "string" || !mongoose.isValidObjectId(user)) {
      res.status(400);
      throw new Error("Invalid activity-log user ID.");
    }
    query.user = user;
  }

  if (entity !== undefined && entity !== "") {
    if (typeof entity !== "string") {
      res.status(400);
      throw new Error("Entity filter must be a string.");
    }
    query.entity = entity;
  }

  if (action !== undefined && action !== "") {
    if (typeof action !== "string") {
      res.status(400);
      throw new Error("Action filter must be a string.");
    }
    query.action = action;
  }

  if (actionType !== undefined && actionType !== "") {
    if (typeof actionType !== "string") {
      res.status(400);
      throw new Error("Action type filter must be a string.");
    }
    query.actionType = actionType;
  }

  const [logs, total] = await Promise.all([
    ActivityLog.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("user", "name email role"),
    ActivityLog.countDocuments(query),
  ]);

  res.json({
    success: true,
    data: logs,
    meta: { page, limit, total },
  });
});

export {
  getStats,
  getUsers,
  getUser,
  getUserAvatarSource,
  uploadUserAvatar,
  deleteUserAvatar,
  updateUser,
  getActivityLogs,
};
