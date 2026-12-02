import { createHash } from "node:crypto";

const fail = (message, statusCode = 400) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
};

export const checkoutKey = (value) => {
  if (
    typeof value !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  ) {
    fail("A valid Idempotency-Key is required for checkout. Refresh checkout and try again.");
  }
  return value.toLowerCase();
};

// Normalize only inputs that influence an order. Prices always come from server pricing.
export const normalizeCheckoutItems = (items) => {
  if (!Array.isArray(items) || !items.length) fail("Cart is empty.");
  const merged = new Map();
  for (const item of items) {
    const productId = String(item?.productId || item?.product || "").toLowerCase();
    if (!/^[0-9a-f]{24}$/.test(productId)) fail("An order item has an invalid product.");
    const quantity = Number(item?.quantity);
    const total = (merged.get(productId) || 0) + quantity;
    if (!Number.isSafeInteger(quantity) || quantity < 1 || !Number.isSafeInteger(total)) {
      fail("Order item quantities must be positive whole numbers.");
    }
    merged.set(productId, total);
  }
  // * Merged entries.
  const mergedEntries = [...merged.entries()];
  return mergedEntries.map(([productId, quantity]) => ({ productId, quantity }));
};

export const checkoutIntent = (body) => {
  if (!body || typeof body !== "object" || Array.isArray(body)) fail("Order details are required.");
  const { deliveryMethod, paymentMethod = "paystack" } = body;
  if (!["own", "thirdparty", "pickup"].includes(deliveryMethod)) fail("Invalid delivery method.");
  if (!["paystack", "pay_on_delivery", "pay_at_pickup"].includes(paymentMethod))
    fail("Invalid payment method.");
  const inputAddress = body.shippingAddress;
  let shippingAddress;
  if (deliveryMethod === "pickup") {
    const phone = inputAddress?.phone;
    if (phone != null && typeof phone !== "string") fail("Shipping address phone must be text.");
    shippingAddress = { phone: phone?.trim() || "" };
  } else {
    if (!inputAddress || typeof inputAddress !== "object" || Array.isArray(inputAddress))
      fail("A shipping address is required.");
    shippingAddress = {};
    for (const field of ["name", "phone", "line1", "line2", "city", "state"]) {
      const value = inputAddress[field] ?? "";
      if (typeof value !== "string" || (field !== "line2" && !value.trim()))
        fail(`Shipping address ${field} is required.`);
      shippingAddress[field] = value.trim();
    }
  }
  const pickupLocationId =
    deliveryMethod === "pickup" ? String(body.pickupLocationId || "").toLowerCase() : "";
  if (deliveryMethod === "pickup" && !/^[0-9a-f]{24}$/.test(pickupLocationId))
    fail("Choose a pickup location.");
  return {
    items: normalizeCheckoutItems(body.items),
    deliveryMethod,
    paymentMethod,
    shippingAddress,
    pickupLocationId,
    couponCode: String(body.couponCode || "")
      .trim()
      .toUpperCase(),
  };
};

export const checkoutFingerprint = (intent) => {
  const canonical = {
    ...intent,
    items: [...intent.items].sort((a, b) => a.productId.localeCompare(b.productId)),
  };
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
};

export const assertMatchingCheckout = (order, fingerprint) => {
  if (order.checkoutFingerprint !== fingerprint) {
    fail(
      "This checkout key was already used for a different order. Check your previous order before starting another checkout.",
      409,
    );
  }
};
