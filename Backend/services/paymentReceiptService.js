import ActivityLog from "../models/ActivityLog.js";
import { receiptActivity } from "../utils/securityActivity.js";
import PaymentReceipt from "../models/PaymentReceipt.js";
import Payment from "../models/Payment.js";
import User from "../models/User.js";
import EmailOutbox from "../models/EmailOutbox.js";
import { makeReceipt, receiptEligible } from "../utils/paymentReceipt.js";
import { paymentReceiptEmail } from "./emailTemplates.js";
// ? Issue the immutable receipt, audit event and email in the payment transaction.
export const issuePaymentReceipt = async (order, payment, session) => {
  if (!session?.inTransaction())
    throw new Error("Receipt issuance requires a payment transaction.");
  if (!receiptEligible(order, payment)) return null;
  const existing = await PaymentReceipt.findOne({ order: order._id }).session(session);
  if (existing) return existing;
  const user = order.user
    ? await User.findById(order.user).select("name email").session(session)
    : null;
  const snapshot = makeReceipt(order, payment, user?.name || order.guestName);
  const [receipt] = await PaymentReceipt.create(
    [{ order: order._id, payment: payment._id, snapshot }],
    { session },
  );
  await ActivityLog.create([receiptActivity(receipt, order)], { session });
  const to = user?.email || order.guestEmail;
  if (to)
    await EmailOutbox.updateOne(
      { eventKey: `email:receipt:${order._id}` },
      {
        $setOnInsert: {
          eventKey: `email:receipt:${order._id}`,
          user: order.user || null,
          to,
          toName: user?.name || order.guestName || "",
          ...paymentReceiptEmail(snapshot, user?.name || order.guestName),
          status: "pending",
          nextAttemptAt: new Date(),
        },
      },
      { upsert: true, session },
    );
  return receipt;
};
// Legacy paid orders are viewable only with a matching persisted payment. No bulk historical emails.
export const findReceipt = async (order) => {
  const saved = await PaymentReceipt.findOne({ order: order._id }).lean();
  if (saved) return saved.snapshot;
  const payments = await Payment.find({
    order: order._id,
    status: { $in: ["success", "collected", "reconciled", "refunded"] },
  })
    .sort({ paidAt: 1, _id: 1 })
    .lean();
  const match = payments.find((payment) => receiptEligible(order, payment));
  return match ? makeReceipt(order, match, order.shippingAddress?.name) : null;
};
// ? Find orders eligible for a receipt without fetching each order separately.
export const receiptOrderIds = async (orders) => {
  const ids = orders.map((o) => o._id);
  if (!ids.length) return new Set();
  const [receipts, payments] = await Promise.all([
    PaymentReceipt.find({ order: { $in: ids } })
      .select("order")
      .lean(),
    Payment.find({
      order: { $in: ids },
      status: { $in: ["success", "collected", "reconciled", "refunded"] },
    })
      .select(
        "order provider amount status paidAt channel collectedAmount paystackRef chargedAmount customerFee",
      )
      .lean(),
  ]);
  const result = new Set(receipts.map((r) => String(r.order)));
  const byId = new Map(orders.map((o) => [String(o._id), o]));
  for (const p of payments)
    if (receiptEligible(byId.get(String(p.order)), p)) result.add(String(p.order));
  return result;
};
