// All amounts are integer kobo. Accept only the initialized order amount or a
// provider-confirmed customer-borne fee, never an arbitrary overpayment.
const money = (n) => Number.isSafeInteger(n) && n >= 0;
// ! Only an explicit false value permits live payments.
export const paystackTestOnly = (env = process.env) => env.PAYSTACK_TEST_ONLY !== "false";

export const expectedDomain = (key = process.env.PAYSTACK_SECRET_KEY || "", env = process.env) => {
  if (typeof key !== "string") return null;
  if (/^sk_test_\S+$/.test(key)) return "test";
  if (!paystackTestOnly(env) && /^sk_live_\S+$/.test(key)) return "live";
  return null;
};

// ? Validate the configured safeguard before startup; isolated tests may omit the provider.
export const assertPaystackConfiguration = (env = process.env) => {
  const flag = env.PAYSTACK_TEST_ONLY;
  if (flag !== undefined && flag !== "true" && flag !== "false") {
    throw new Error("PAYSTACK_TEST_ONLY must be true or false.");
  }
  if (!paystackTestOnly(env)) return;

  const secret = env.PAYSTACK_SECRET_KEY;
  const publicKey = env.PAYSTACK_PUBLIC_KEY;
  if ((secret || env.NODE_ENV === "production") && expectedDomain(secret || "", env) !== "test") {
    throw new Error("PAYSTACK_TEST_ONLY requires a Paystack test secret key (sk_test_).");
  }
  if (publicKey && !/^pk_test_\S+$/.test(publicKey)) {
    throw new Error("PAYSTACK_TEST_ONLY requires a test public key (pk_test_) when supplied.");
  }
};
export const terminalUnpaid = (status) => ["failed", "abandoned"].includes(status);
export function assessCharge(payment, order, data, domain = expectedDomain()) {
  if (
    !data ||
    data.reference !== payment.paystackRef ||
    !domain ||
    (domain === "live" && paystackTestOnly()) ||
    data.domain !== domain
  )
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
