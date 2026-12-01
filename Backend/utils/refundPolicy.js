import { assessCharge, expectedDomain, terminalUnpaid } from "./paystackPolicy.js";

export const REFUND_STATES = [
  "authorized",
  "pending",
  "processing",
  "needs-attention",
  "failed",
  "processed",
];
const positiveMoney = (value) => Number.isSafeInteger(value) && value > 0;

// A refund always targets one verified charge, never a client-supplied amount.
export const refundKind = (payment, order) => {
  if (
    !order ||
    typeof payment.paystackRef !== "string" ||
    !payment.paystackRef ||
    payment.provider !== "paystack" ||
    order.paymentMethod !== "paystack" ||
    payment.refund ||
    !positiveMoney(payment.chargedAmount)
  )
    return null;
  const primary = order.paymentRef === payment.paystackRef;
  if (primary) {
    return payment.status === "success" &&
      !payment.reviewReason &&
      order.paymentStatus === "paid" &&
      order.status === "confirmed" &&
      !order.paymentReviewRequired &&
      !order.assignedCourier &&
      !order.completedAt &&
      !order.handoffOtpVerifiedAt &&
      !order.stockRestoredAt &&
      !order.salesCountedAt
      ? "primary"
      : null;
  }
  if (payment.status !== "review") return null;
  if (
    payment.reviewReason === "duplicate_payment" &&
    order.paymentRef &&
    ["paid", "refunded"].includes(order.paymentStatus)
  )
    return "duplicate";
  if (payment.reviewReason === "late_payment" && ["cancelled", "refunded"].includes(order.status))
    return "late";
  return null;
};
export const settledAttempt = (payment) =>
  !payment.reviewReason &&
  (terminalUnpaid(payment.status) ||
    (payment.status === "refunded" && payment.refund?.state === "processed"));
export const verifiedRefundCharge = (payment, order, data, domain = expectedDomain()) => {
  if (!order) return null;
  const result = assessCharge(payment, order, data, domain);
  if (
    result.status !== "success" ||
    !positiveMoney(data.id) ||
    result.chargedAmount !== payment.chargedAmount ||
    payment.gatewayDomain !== domain
  )
    return null;
  return { transactionId: data.id, amount: result.chargedAmount, domain };
};

// Only the separately fetched refund record may establish financial completion.
export const refundEvidence = (refund, data) => {
  if (
    !data ||
    typeof data.reference !== "string" ||
    data.reference.toLowerCase() !== refund.reference.toLowerCase() ||
    data.domain !== refund.domain ||
    data.currency !== "NGN" ||
    data.amount !== refund.amount ||
    !positiveMoney(data.id) ||
    (refund.gatewayId && data.id !== refund.gatewayId) ||
    (typeof data.transaction === "object" ? data.transaction?.id : data.transaction) !==
      refund.transactionId ||
    !REFUND_STATES.slice(1).includes(data.status)
  )
    return null;
  return { gatewayId: data.id, state: data.status };
};

// A delayed response must never undo a provider-confirmed completed refund.
export const nextRefundState = (current, incoming) => {
  if (current === "processed") return current;
  if (incoming === "processed") return incoming;
  if (current !== "authorized" && incoming === "pending") return current;
  return incoming;
};
