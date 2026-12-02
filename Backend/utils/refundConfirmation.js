const isPositiveInteger = (value) => Number.isSafeInteger(value) && value > 0;
const isValidDate = (value) => value != null && Number.isFinite(new Date(value).getTime());

export const validRefundReference = (value) =>
  typeof value === "string" && /^NRJ-RF-[a-f0-9]{24}$/.test(value);

// ! The order history is a customer projection, not the authority for financial completion.
export const makeRefundConfirmation = (order, payment) => {
  const refund = payment?.refund;
  if (
    !order ||
    !payment ||
    String(order._id) !== String(payment.order) ||
    payment.provider !== "paystack" ||
    payment.status !== "refunded" ||
    !refund ||
    refund.state !== "processed" ||
    !validRefundReference(refund.reference) ||
    refund.reference !== `NRJ-RF-${payment._id}` ||
    !isPositiveInteger(refund.gatewayId) ||
    !isPositiveInteger(refund.transactionId) ||
    !isPositiveInteger(refund.amount) ||
    refund.amount !== payment.chargedAmount ||
    !["test", "live"].includes(refund.domain) ||
    refund.domain !== payment.gatewayDomain ||
    !["primary", "duplicate", "late"].includes(refund.kind) ||
    !isValidDate(refund.processedAt) ||
    !order.orderNumber ||
    !payment.paystackRef
  )
    return null;
  const entry = order.refunds?.find((item) => item.reference === refund.reference);
  if (
    !entry ||
    entry.state !== "processed" ||
    entry.amount !== refund.amount ||
    entry.kind !== refund.kind ||
    entry.domain !== refund.domain ||
    !isValidDate(entry.processedAt) ||
    new Date(entry.processedAt).getTime() !== new Date(refund.processedAt).getTime()
  )
    return null;

  return {
    reference: refund.reference,
    orderNumber: order.orderNumber,
    paymentReference: payment.paystackRef,
    amount: refund.amount,
    currency: "NGN",
    kind: refund.kind,
    domain: refund.domain,
    verifiedAt: new Date(refund.processedAt).toISOString(),
    providerRefundId: refund.gatewayId,
  };
};
