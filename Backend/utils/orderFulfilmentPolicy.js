// ! Fulfilment readiness is a staff decision, not a side effect of payment.
export const ORDER_STATUSES = Object.freeze([
  "pending",
  "confirmed",
  "preparing",
  "ready_for_delivery",
  "ready_for_pickup",
  "on_the_way",
  "delivered",
  "picked_up",
  "cancelled",
  "refunded",
]);
export const COURIER_QUEUE_STATUSES = Object.freeze([
  "confirmed",
  "preparing",
  "ready_for_delivery",
  "on_the_way",
]);
const PAID = ["paid", "collected", "reconciled"];
const PREPARATION = ["confirmed", "preparing"];
export const fulfilmentPaymentEligible = (order) => {
  if (order.paymentReviewRequired || order.stockRestoredAt || order.paymentStatus === "refunded")
    return false;
  if (order.paymentMethod === "pay_on_delivery")
    return order.deliveryMethod === "own" && order.paymentStatus === "unpaid";
  if (order.paymentMethod === "pay_at_pickup")
    return order.deliveryMethod === "pickup" && order.paymentStatus === "unpaid";
  return order.paymentMethod === "paystack" && ["paid", "reconciled"].includes(order.paymentStatus);
};
export const canAssignCourier = (order) =>
  order.deliveryMethod === "own" &&
  [...PREPARATION, "ready_for_delivery"].includes(order.status) &&
  fulfilmentPaymentEligible(order) &&
  !order.handoffOtpVerifiedAt &&
  !order.completedAt;
export const canStartDelivery = (order) =>
  canAssignCourier(order) &&
  order.status === "ready_for_delivery" &&
  Boolean(order.assignedCourier);
// A legacy delivery order mistakenly labelled ready_for_pickup may be repaired
// explicitly, but never if its stock or handoff has already been completed.
export const canRepairDeliveryStatus = (order) =>
  ["own", "thirdparty"].includes(order.deliveryMethod) &&
  order.status === "ready_for_pickup" &&
  fulfilmentPaymentEligible(order) &&
  !order.completedAt &&
  !order.handoffOtpVerifiedAt;
export const adminStatusOptions = (order) => {
  const { status, deliveryMethod: method } = order;
  if (status === "refunded") return [];
  if (["delivered", "picked_up", "cancelled"].includes(status)) {
    // A generic status update cannot establish that money was returned.
    return [];
  }
  if (
    order.paymentReviewRequired ||
    order.stockRestoredAt ||
    order.completedAt ||
    order.handoffOtpVerifiedAt
  )
    return [];
  if (!["own", "thirdparty", "pickup"].includes(method)) return [];
  const ready = method === "pickup" ? "ready_for_pickup" : "ready_for_delivery";
  const eligible = fulfilmentPaymentEligible(order);
  const options = [];
  if (eligible) {
    if (status === "confirmed") options.push("preparing", ready);
    if (status === "preparing") options.push(ready);
    if (status === "ready_for_delivery" && method === "thirdparty") options.push("on_the_way");
    if (status === "on_the_way" && method === "thirdparty") options.push("delivered");
    if (canRepairDeliveryStatus(order)) options.push("ready_for_delivery");
  }
  // Paid orders require an actual refund workflow; never release their stock here.
  // Pending Paystack attempts still require the controller's gateway verification.
  if (
    ["pending", ...PREPARATION, ready].includes(status) &&
    ![...PAID, "refunded"].includes(order.paymentStatus)
  )
    options.push("cancelled");
  return options;
};
export const canReissuePickupCode = (order) =>
  order.deliveryMethod === "pickup" &&
  order.status === "ready_for_pickup" &&
  fulfilmentPaymentEligible(order) &&
  !order.completedAt &&
  !order.handoffOtpVerifiedAt;
export const adminFulfilmentActions = (order) => ({
  allowedStatusTransitions: adminStatusOptions(order),
  canAssignCourier: canAssignCourier(order),
  canReissuePickupCode: canReissuePickupCode(order),
  canRepairDeliveryStatus: canRepairDeliveryStatus(order),
});
