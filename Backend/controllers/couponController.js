import asyncHandler from "express-async-handler";
import Coupon from "../models/Coupon.js";
import Product from "../models/Product.js";
import mongoose from "mongoose";
import { normalizeCheckoutItems } from "../utils/checkoutIdentity.js";
import {
  countCouponReservations,
  couponEntitlement,
  lockCoupon,
} from "../services/couponService.js";

// ? Run coupon changes in a transaction.
const withCouponTransaction = async (id, callback) => {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(async () => {
      const coupon = await lockCoupon(id, session);
      return callback(coupon, session);
    });
  } finally {
    await session.endSession();
  }
};

// ? Raise a coupon conflict error.
const conflict = (message) => {
  const error = new Error(message);
  error.statusCode = 409;
  throw error;
};

// @DESCRIPTION Validate a coupon code against a cart
// @ROUTE       POST /api/v1/coupons/validate
// @ACCESS      Public
const validateCoupon = asyncHandler(async (req, res) => {
  const { code, subtotal, items } = req.body;
  if (typeof code !== "string" || !code.trim()) {
    res.status(400);
    throw new Error("Coupon code is required");
  }
  const coupon = await Coupon.findOne({ code: code.trim().toUpperCase(), isActive: true });
  if (!coupon) {
    res.status(404);
    throw new Error("Invalid coupon code");
  }

  // The legacy preview accepts an unrestricted subtotal, but category-scoped
  // discounts require actual product IDs and quantities, not client categories.
  let lines = [];
  let subtotalKobo = subtotal;
  if (items !== undefined || coupon.applicableCategories.length) {
    const normalized = normalizeCheckoutItems(items);
    const products = await Product.find({
      _id: { $in: normalized.map((item) => item.productId) },
      isActive: true,
    });
    const byId = new Map(products.map((product) => [String(product._id), product]));
    lines = normalized.map((item) => {
      const product = byId.get(item.productId);
      if (!product) {
        res.status(400);
        throw new Error("One or more products are unavailable.");
      }
      return { category: product.category, price: product.price, quantity: item.quantity };
    });
    subtotalKobo = lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
  }
  const { discountKobo } = await couponEntitlement(coupon, subtotalKobo, lines);

  res.json({
    success: true,
    data: {
      code: coupon.code,
      type: coupon.type,
      value: coupon.type === "percent" ? coupon.value : coupon.value / 100,
      discount: discountKobo,
      minOrder: coupon.minOrder,
    },
  });
});

// @DESCRIPTION List all coupons (admin)
// @ROUTE       GET /api/v1/coupons
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const getCoupons = asyncHandler(async (_req, res) => {
  const coupons = await Coupon.find().sort("-createdAt");
  res.json({ success: true, data: coupons });
});

// @DESCRIPTION Create a new coupon (admin)
// @ROUTE       POST /api/v1/coupons
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const createCoupon = asyncHandler(async (req, res) => {
  const {
    code,
    type,
    value,
    minOrder,
    maxDiscount,
    expiryDate,
    usageLimit,
    applicableCategories,
    isActive,
  } = req.body;

  const coupon = await Coupon.create({
    code,
    type,
    value,
    minOrder,
    maxDiscount,
    expiryDate,
    usageLimit,
    applicableCategories,
    isActive,
  });

  req.activity = {
    action: "coupon.created",
    entity: "coupon",
    entityId: coupon._id,
    entityName: coupon.code,
    actionType: "create",
    description: `${req.user.name} created coupon "${coupon.code}"`,
  };

  res.status(201).json({ success: true, data: coupon });
});

// @DESCRIPTION Update a coupon (admin)
// @ROUTE       PUT /api/v1/coupons/:id
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const updateCoupon = asyncHandler(async (req, res) => {
  const allowed = [
    "code",
    "type",
    "value",
    "minOrder",
    "maxDiscount",
    "expiryDate",
    "usageLimit",
    "applicableCategories",
    "isActive",
  ];

  const { coupon, changes } = await withCouponTransaction(
    req.params.id,
    async (coupon, session) => {
      const changes = [];
      for (const key of allowed) {
        if (req.body[key] !== undefined) {
          const oldValue = coupon[key];
          coupon[key] = req.body[key];
          if (JSON.stringify(oldValue) !== JSON.stringify(coupon[key])) {
            changes.push({ field: key, from: oldValue, to: coupon[key] });
          }
        }
      }
      if (coupon.isModified("usageLimit") && coupon.usageLimit != null) {
        const reserved = await countCouponReservations(coupon._id, session);
        if (coupon.usageLimit < coupon.usedCount + reserved) {
          conflict("Usage limit cannot be lower than existing redemptions and reservations.");
        }
      }
      await coupon.save({ session });
      return { coupon, changes };
    },
  );

  if (changes.length > 0) {
    const fieldLabels = {
      code: "code",
      value: "discount",
      minOrder: "minimum order",
      expiryDate: "expiry date",
      usageLimit: "usage limit",
      isActive: "status",
    };

    // Format values for human-readable display
    changes.forEach((c) => {
      if (c.field === "value" || c.field === "minOrder") {
        c.from = `₦${Math.round(c.from / 100).toLocaleString()}`;
        c.to = `₦${Math.round(c.to / 100).toLocaleString()}`;
      } else if (c.field === "expiryDate") {
        c.from = c.from ? new Date(c.from).toLocaleDateString() : "-";
        c.to = c.to ? new Date(c.to).toLocaleDateString() : "-";
      }
    });

    const fieldNames = changes.map((c) => fieldLabels[c.field] || c.field).join(", ");
    req.activity = {
      action: "coupon.updated",
      entity: "coupon",
      entityId: coupon._id,
      entityName: coupon.code,
      actionType: "update",
      changes,
      description: `${req.user.name} updated the ${fieldNames} of ${coupon.code}`,
    };
  }

  res.json({ success: true, data: coupon });
});

// @DESCRIPTION Delete a coupon (admin)
// @ROUTE       DELETE /api/v1/coupons/:id
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const deleteCoupon = asyncHandler(async (req, res) => {
  const coupon = await withCouponTransaction(req.params.id, async (coupon, session) => {
    if (await countCouponReservations(coupon._id, session)) {
      conflict("Coupon has pending orders. Deactivate it instead of deleting it.");
    }
    await coupon.deleteOne({ session });
    return coupon;
  });

  req.activity = {
    action: "coupon.deleted",
    entity: "coupon",
    entityId: coupon._id,
    entityName: coupon.code,
    actionType: "delete",
    description: `${req.user.name} deleted coupon "${coupon.code}"`,
  };

  res.json({ success: true, message: "Coupon deleted" });
});

export { validateCoupon, getCoupons, createCoupon, updateCoupon, deleteCoupon };
