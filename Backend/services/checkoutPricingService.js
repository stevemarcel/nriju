import mongoose from "mongoose";
import { normalizeCheckoutItems } from "../utils/checkoutIdentity.js";
import Category from "../models/Category.js";
import Order from "../models/Order.js";
import Coupon from "../models/Coupon.js";
import { couponEntitlement, lockCoupon } from "./couponService.js";
import PickupLocation from "../models/PickupLocation.js";
import Product from "../models/Product.js";
import Setting from "../models/Setting.js";
import { computeAvailableStock } from "./inventoryService.js";
import {
  allowedMethods,
  isDeliveryStateAllowed,
  calculateDeliveryFeeKobo,
  cartEta,
  configuredDeliveryFee,
  DEFAULT_DELIVERY_FEE_STEP_KOBO,
  DEFAULT_DELIVERY_FEES_KOBO,
} from "../utils/delivery.js";
import {
  calculateOrderTotalKobo,
  calculateVatKobo,
  configuredVatRateBasisPoints,
  DEFAULT_VAT_RATE_BASIS_POINTS,
} from "../utils/pricing.js";

// * Settings used by checkout quotes and order creation.
const CHECKOUT_SETTING_KEYS = [
  "delivery_states_own",
  "delivery_states_thirdparty",
  "delivery_fee_own",
  "delivery_fee_thirdparty",
  "delivery_fee_increment_per_5000",
  "vat_rate_basis_points",
  "pay_on_delivery_enabled",
  "pay_on_delivery_max_order_kobo",
  "pickup_available",
];

const fail = (message, statusCode = 400, details = undefined) => {
  const error = new Error(message);
  error.status = statusCode;
  error.statusCode = statusCode;
  if (details) error.details = details;
  throw error;
};

const withSession = (query, session) => (session ? query.session(session) : query);

const getSettings = async (session) => {
  const query = Setting.find({ key: { $in: CHECKOUT_SETTING_KEYS } })
    .select("key value")
    .lean();
  const settings = await withSession(query, session);
  return Object.fromEntries(settings.map((setting) => [setting.key, setting.value]));
};

const getCoupon = async ({ couponCode, subtotalKobo, lines, session }) => {
  if (!couponCode) return { coupon: null, discountKobo: 0, freeShipping: false };
  const query = Coupon.findOne({
    code: String(couponCode).trim().toUpperCase(),
    isActive: true,
  });
  let coupon = await withSession(query, session);
  if (!coupon) fail("Invalid coupon code.");
  if (session) coupon = await lockCoupon(coupon._id, session);
  return { coupon, ...(await couponEntitlement(coupon, subtotalKobo, lines, session)) };
};

const getPickupLocation = async (pickupLocationId, session) => {
  if (!pickupLocationId || !mongoose.isValidObjectId(pickupLocationId)) {
    fail("Choose a pickup location.");
  }
  const location = await withSession(
    PickupLocation.findOne({ _id: pickupLocationId, isActive: true }),
    session,
  );
  if (!location) fail("The selected pickup location is unavailable.", 409);
  return location;
};

// ? Price and validate a cart using authoritative product, stock and fulfilment data.
export const calculateCheckoutPricing = async ({
  items,
  deliveryMethod,
  couponCode,
  pickupLocationId,
  shippingAddress,
  session = null,
  checkStock = true,
}) => {
  const normalizedItems = normalizeCheckoutItems(items);
  const productIds = normalizedItems.map((item) => item.productId);
  // ! A MongoDB transaction must not execute operations in parallel on the same session.
  const productsQuery = withSession(Product.find({ _id: { $in: productIds } }), session);
  const [products, settings] = session
    ? [await productsQuery, await getSettings(session)]
    : await Promise.all([productsQuery, getSettings(session)]);
  if (
    deliveryMethod !== "pickup" &&
    (session || shippingAddress?.state) &&
    !isDeliveryStateAllowed(settings[`delivery_states_${deliveryMethod}`], shippingAddress?.state)
  ) {
    fail(
      "This delivery method is not available in your state. Choose another method or pickup.",
      409,
    );
  }
  const productMap = new Map(products.map((product) => [String(product._id), product]));

  const activeCategories = await withSession(
    Category.find({ _id: { $in: products.map((p) => p.category) }, isActive: true }).select("_id"),
    session,
  );
  const active = new Set(activeCategories.map((category) => String(category._id)));
  // ! Existing maxDailyQty applies to orders placed on the current Lagos calendar day.
  const dayStart = new Date(Date.now() + 3_600_000);
  dayStart.setUTCHours(0, 0, 0, 0);
  dayStart.setTime(dayStart.getTime() - 3_600_000);
  const dayEnd = new Date(dayStart.getTime() + 86_400_000);
  let subtotalKobo = 0;
  const orderItems = [];
  for (const item of normalizedItems) {
    const product = productMap.get(item.productId);
    if (!product || !product.isActive || !active.has(String(product.category)))
      fail("One or more products are unavailable.", 404);

    if (product.maxDailyQty > 0) {
      const usage = Order.aggregate([
        {
          $match: {
            createdAt: { $gte: dayStart, $lt: dayEnd },
            status: { $nin: ["cancelled", "refunded"] },
            "items.product": product._id,
          },
        },
        { $unwind: "$items" },
        { $match: { "items.product": product._id } },
        { $group: { _id: null, quantity: { $sum: "$items.quantity" } } },
      ]);
      if (session) usage.session(session);
      const [used] = await usage;
      if ((used?.quantity || 0) + item.quantity > product.maxDailyQty)
        fail(`${product.name} has reached its daily order quantity limit.`, 409);
    }

    if (checkStock) {
      const available = await computeAvailableStock(product._id, session);
      if (available < item.quantity) {
        fail(`${product.name} has only ${available} available.`, 409);
      }
    }

    subtotalKobo += product.price * item.quantity;
    if (!Number.isSafeInteger(subtotalKobo)) fail("Order total is too large.");
    orderItems.push({
      product: product._id,
      name: product.name,
      price: product.price,
      quantity: item.quantity,
      image: product.images?.[0] || "",
      stockAllocations: [],
      costOfGoodsSold: null,
    });
  }

  const productTypes = products.map((product) => product.productType);
  const availableDeliveryMethods = allowedMethods(productTypes);
  if (
    deliveryMethod === "pickup" &&
    (settings.pickup_available === false || settings.pickup_available === "false")
  ) {
    fail("Store pickup is currently unavailable.", 409);
  }
  if (!availableDeliveryMethods.includes(deliveryMethod)) {
    fail("This delivery method is not available for the products in your cart.", 409, {
      availableDeliveryMethods,
    });
  }

  const pickupLocation =
    deliveryMethod === "pickup" ? await getPickupLocation(pickupLocationId, session) : null;
  const { coupon, discountKobo, freeShipping } = await getCoupon({
    couponCode,
    subtotalKobo,
    lines: orderItems.map((item) => ({
      ...item,
      category: productMap.get(String(item.product)).category,
    })),
    session,
  });

  let deliveryFeeKobo = 0;
  if (deliveryMethod !== "pickup" && !freeShipping) {
    const settingKey = deliveryMethod === "own" ? "delivery_fee_own" : "delivery_fee_thirdparty";
    deliveryFeeKobo = calculateDeliveryFeeKobo({
      subtotalKobo,
      baseFeeKobo: configuredDeliveryFee(
        settings[settingKey],
        DEFAULT_DELIVERY_FEES_KOBO[deliveryMethod],
      ),
      feeStepKobo: configuredDeliveryFee(
        settings.delivery_fee_increment_per_5000,
        DEFAULT_DELIVERY_FEE_STEP_KOBO,
      ),
      deliveryMethod,
    });
  }

  const vatRateBasisPoints = configuredVatRateBasisPoints(
    settings.vat_rate_basis_points,
    DEFAULT_VAT_RATE_BASIS_POINTS,
  );
  const vatAmountKobo = calculateVatKobo({
    subtotalKobo,
    discountKobo,
    vatRateBasisPoints,
  });
  const totalKobo = calculateOrderTotalKobo({
    subtotalKobo,
    discountKobo,
    vatKobo: vatAmountKobo,
    deliveryFeeKobo,
  });

  // ! The existing payment lifecycle has no zero-value settlement path.
  if (totalKobo === 0) fail("Zero-total orders are not supported. Adjust your coupon or cart.");

  const podMaxOrder = Number(settings.pay_on_delivery_max_order_kobo);
  const payOnDelivery = {
    enabled:
      settings.pay_on_delivery_enabled !== false &&
      settings.pay_on_delivery_enabled !== "false" &&
      ["own", "pickup"].includes(deliveryMethod) &&
      (!Number.isSafeInteger(podMaxOrder) || podMaxOrder <= 0 || totalKobo <= podMaxOrder),
    maximumOrderKobo: Number.isSafeInteger(podMaxOrder) ? podMaxOrder : null,
  };

  return {
    normalizedItems,
    products,
    orderItems,
    subtotalKobo,
    discountKobo,
    vatRateBasisPoints,
    vatAmountKobo,
    deliveryFeeKobo,
    totalKobo,
    coupon,
    freeShipping,
    pickupLocation,
    availableDeliveryMethods,
    eta: cartEta(productTypes),
    payOnDelivery,
  };
};
