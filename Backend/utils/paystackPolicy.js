// All amounts are integer kobo. Accept only the initialized order amount or a
// provider-confirmed customer-borne fee, never an arbitrary overpayment.
const money = (n) => Number.isSafeInteger(n) && n >= 0;
export const expectedDomain = (key = process.env.PAYSTACK_SECRET_KEY || "") =>
  key.startsWith("sk_test_") ? "test" : key.startsWith("sk_live_") ? "live" : null;
export const terminalUnpaid = (status) => ["failed", "abandoned"].includes(status);
export function assessCharge(payment, order, data, domain = expectedDomain()) {
  if (!data || data.reference !== payment.paystackRef || !domain || data.domain !== domain)
    return { status: "review", reason: "reference_or_environment_mismatch" };
  if (data.status !== "success") {
    if (terminalUnpaid(data.status)) return { status: data.status };
    if (["pending", "ongoing", "processing", "queued"].includes(data.status))
      return { status: "pending" };
    return { status: "review", reason: "unexpected_gateway_status" };
  }
  let metadata = data.metadata;
  if (typeof metadata === "string") {
    try {
      metadata = JSON.parse(metadata);
    } catch {
      metadata = null;
    }
  }
  if (
    String(metadata?.orderId || "") !== String(order._id) ||
    (metadata?.userId && String(metadata.userId) !== String(order.user?._id || order.user)) ||
    (metadata?.orderNumber && metadata.orderNumber !== order.orderNumber)
  )
    return { status: "review", reason: "order_identity_mismatch" };
  const total = order.total;
  if (
    order.paymentMethod !== "paystack" ||
    !money(total) ||
    total <= 0 ||
    payment.amount !== total ||
    data.currency !== "NGN" ||
    !money(data.amount) ||
    !money(data.fees) ||
    !Number.isFinite(new Date(data.paid_at || data.paidAt || "").getTime())
  )
    return { status: "review", reason: "invalid_payment_details" };
  if (data.requested_amount != null && data.requested_amount !== total)
    return { status: "review", reason: "requested_amount_mismatch" };
  const extra = data.amount - total;
  if (extra < 0 || (extra > 0 && (data.requested_amount !== total || extra !== data.fees)))
    return { status: "review", reason: "charged_amount_mismatch" };
  return {
    status: "success",
    chargedAmount: data.amount,
    gatewayFee: data.fees,
    customerFee: extra,
    requestedAmount: total,
    paidAt: new Date(data.paid_at || data.paidAt),
  };
}
export const successfulDisposition = (payment, order) => {
  if (
    order.paymentStatus === "refunded" &&
    order.paymentRef === payment.paystackRef &&
    ["success", "refunded"].includes(payment.status)
  )
    return "replay";
  if (["cancelled", "refunded"].includes(order.status) || order.stockRestoredAt)
    return "late_payment";
  if (
    order.paymentStatus === "paid" &&
    order.paymentRef === payment.paystackRef &&
    payment.status === "success"
  )
    return "replay";
  if (["paid", "collected", "reconciled", "refunded"].includes(order.paymentStatus))
    return "duplicate_payment";
  if (order.status !== "pending") return "unexpected_order_state";
  return "confirm";
};
export const mayReleaseStock = (payments) =>
  payments.every((p) => terminalUnpaid(p.status) && !p.reviewReason);
export const paymentState = (order) =>
  order.paymentReviewRequired || (order.status === "cancelled" && order.paymentStatus === "paid")
    ? "review"
    : ["paid", "collected", "reconciled"].includes(order.paymentStatus)
      ? "success"
      : order.paymentStatus === "refunded"
        ? "refunded"
        : order.status === "cancelled"
          ? "cancelled"
          : order.paymentStatus === "failed"
            ? "failed"
            : "pending";
