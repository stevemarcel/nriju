// ! Only persisted, full-amount payment records qualify. Fulfilment alone is not proof.
export const receiptEligible = (order, payment) => {
  if (
    !order ||
    !payment ||
    String(payment.order) !== String(order._id) ||
    !Number.isSafeInteger(order.total) ||
    order.total < 0 ||
    payment.amount !== order.total ||
    !payment.paidAt ||
    !Number.isFinite(new Date(payment.paidAt).getTime())
  )
    return false;
  if (payment.provider === "paystack") {
    if (payment.chargedAmount != null || payment.customerFee != null) {
      if (
        !Number.isSafeInteger(payment.chargedAmount) ||
        !Number.isSafeInteger(payment.customerFee) ||
        payment.customerFee < 0 ||
        payment.chargedAmount - payment.customerFee !== order.total
      )
        return false;
    }
    return (
      order.paymentMethod === "paystack" &&
      ["success", "refunded"].includes(payment.status) &&
      ["paid", "refunded"].includes(order.paymentStatus) &&
      Boolean(order.paymentRef && payment.paystackRef === order.paymentRef)
    );
  }
  return (
    payment.provider === "offline" &&
    ["pay_on_delivery", "pay_at_pickup"].includes(order.paymentMethod) &&
    ["collected", "reconciled", "refunded"].includes(payment.status) &&
    ["collected", "reconciled", "refunded"].includes(order.paymentStatus) &&
    payment.collectedAmount === order.total &&
    ["cash", "pos", "transfer"].includes(payment.channel)
  );
};
export const makeReceipt = (order, payment, customerName) => {
  if (!receiptEligible(order, payment)) return null;
  const names = {
    cash: "Cash",
    pos: "POS card payment",
    transfer: "Bank transfer",
    card: "Card",
    bank_transfer: "Bank transfer",
    bank: "Bank payment",
    ussd: "USSD",
    mobile_money: "Mobile money",
  };
  const items = order.items.map((item) => ({
    name: String(item.name),
    quantity: item.quantity,
    price: item.price,
  }));
  return {
    orderId: String(order._id),
    receiptNumber: `RCP-${order.orderNumber}`,
    orderNumber: order.orderNumber,
    customerName: String(customerName || order.shippingAddress?.name || "Nriju customer"),
    paidAt: new Date(payment.paidAt).toISOString(),
    method:
      payment.provider === "paystack"
        ? `Paystack${names[payment.channel] ? ` · ${names[payment.channel]}` : ""}`
        : names[payment.channel],
    reference: payment.paystackRef || payment.collectionReference || String(payment._id),
    items,
    subtotal: order.subtotal,
    discount: order.discount || 0,
    deliveryFee: order.deliveryFee || 0,
    vatAmount: order.vatAmount || 0,
    total: order.total,
    customerFee: payment.provider === "paystack" ? payment.customerFee || 0 : 0,
    chargedAmount:
      payment.provider === "paystack" ? (payment.chargedAmount ?? order.total) : order.total,
    testMode:
      payment.provider === "paystack" &&
      (payment.gatewayDomain === "test" || payment.metadata?.domain === "test"),
    currency: "NGN",
  };
};
