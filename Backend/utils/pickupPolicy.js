// Shared, dependency-free policy for pickup queue and mutation authorization.
export const isAdmin = (user) => ["admin", "superAdmin"].includes(user.role);
export const locationScope = (user) =>
  isAdmin(user) ? {} : { "pickupLocation.location": { $in: user.pickupLocationIds || [] } };
export const baseScope = (user) => ({ deliveryMethod: "pickup", ...locationScope(user) });
export const codeStatus = (order, now = Date.now()) => {
  if (order.handoffOtpVerifiedAt) return "used";
  if (!order.handoffOtpVersion || !order.handoffOtpExpiresAt) return "not_issued";
  if (
    !Number.isFinite(new Date(order.handoffOtpExpiresAt).getTime()) ||
    new Date(order.handoffOtpExpiresAt).getTime() <= now
  )
    return "expired";
  if (order.handoffOtpAttemptCount >= 5) return "locked";
  return "valid";
};
export const paymentEligible = (order) =>
  !order.paymentReviewRequired &&
  !order.stockRestoredAt &&
  (order.paymentMethod === "pay_at_pickup"
    ? order.paymentStatus === "unpaid"
    : order.paymentMethod === "paystack" && ["paid", "reconciled"].includes(order.paymentStatus));
export const serializePickupOrder = (order) => {
  const safe = { ...order };
  delete safe.handoffOtpVersion;
  return { ...safe, codeStatus: codeStatus(order), paymentEligible: paymentEligible(order) };
};
