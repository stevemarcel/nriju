import Coupon from "../models/Coupon.js";
import Order from "../models/Order.js";

const fail = (message, status = 400) => {
  const error = new Error(message);
  error.status = status;
  error.statusCode = status;
  throw error;
};

// An unconfirmed order is the reservation. This also counts orders created
// before this change, without backfilling counters or releasing unresolved payments.
export const countCouponReservations = (couponId, session) => {
  const query = Order.countDocuments({
    coupon: couponId,
    status: "pending",
    couponRedeemedAt: null,
  });
  return session ? query.session(session) : query;
};

// Serialize every checkout for this coupon on its own document. The write and
// pending order creation must commit together; a conflicting transaction retries.
export const lockCoupon = async (couponId, session) => {
  if (!session?.inTransaction()) throw new Error("Coupon reservation requires a transaction.");
  const coupon = await Coupon.findOneAndUpdate(
    { _id: couponId },
    { $inc: { reservationVersion: 1 } },
    { returnDocument: "after", session },
  );
  if (!coupon) fail("Invalid coupon code.", 404);
  return coupon;
};

export const couponEntitlement = async (coupon, subtotalKobo, lines, session) => {
  if (!coupon?.isActive) fail("Invalid coupon code.");
  if (coupon.expiryDate <= new Date()) fail("Coupon has expired.");
  const reserved = await countCouponReservations(coupon._id, session);
  if (coupon.usageLimit != null && coupon.usedCount + reserved >= coupon.usageLimit) {
    fail("Coupon usage limit has been reached.", 409);
  }
  if (!Number.isSafeInteger(subtotalKobo) || subtotalKobo < 0) fail("Invalid cart subtotal.");
  if (subtotalKobo < coupon.minOrder) {
    fail(`Minimum order for this coupon is ₦${(coupon.minOrder / 100).toLocaleString("en-NG")}.`);
  }
  if (
    coupon.type === "percent" &&
    (!Number.isInteger(coupon.value) || coupon.value > 100 || coupon.value < 0)
  ) {
    fail("Coupon discount is invalid.");
  }
  const categories = new Set(coupon.applicableCategories.map(String));
  const eligible = categories.size
    ? lines.filter((line) => categories.has(String(line.category)))
    : lines;
  if (categories.size && !eligible.length) {
    fail("Coupon does not apply to the products in this cart.");
  }
  const eligibleSubtotal = categories.size
    ? eligible.reduce((sum, line) => sum + line.price * line.quantity, 0)
    : subtotalKobo;
  if (
    !Number.isSafeInteger(eligibleSubtotal) ||
    eligibleSubtotal < 0 ||
    eligibleSubtotal > subtotalKobo
  ) {
    fail("Invalid eligible coupon subtotal.");
  }
  return {
    discountKobo: Math.max(0, Math.min(eligibleSubtotal, coupon.discountKoboFor(eligibleSubtotal))),
    freeShipping: coupon.type === "freeship",
  };
};
