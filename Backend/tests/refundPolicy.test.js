import test from "node:test";
import assert from "node:assert/strict";
import {
  refundKind,
  verifiedRefundCharge,
  refundEvidence,
  nextRefundState,
  settledAttempt,
} from "../utils/refundPolicy.js";

const order = {
  _id: "order",
  user: "customer",
  orderNumber: "NRJ-TEST",
  total: 10000,
  paymentMethod: "paystack",
  paymentStatus: "paid",
  status: "confirmed",
  paymentRef: "charge",
};
const payment = {
  provider: "paystack",
  paystackRef: "charge",
  status: "success",
  amount: 10000,
  chargedAmount: 10150,
  gatewayDomain: "test",
};
const charge = {
  id: 123,
  status: "success",
  domain: "test",
  reference: "charge",
  currency: "NGN",
  amount: 10150,
  fees: 150,
  requested_amount: 10000,
  paid_at: "2026-12-01T00:00:00Z",
  metadata: { orderId: "order", userId: "customer", orderNumber: "NRJ-TEST" },
};
const refund = {
  reference: "NRJ-RF-fixture",
  transactionId: 123,
  amount: 10150,
  domain: "test",
  state: "authorized",
};
const evidence = {
  id: 234,
  reference: refund.reference,
  transaction: 123,
  amount: 10150,
  domain: "test",
  currency: "NGN",
  status: "processed",
};

test("only a verified unprepared main order can be considered for a full refund", () => {
  assert.equal(refundKind(payment, order), "primary");
  for (const patch of [
    { status: "preparing" },
    { status: "delivered" },
    { assignedCourier: "courier" },
    { completedAt: new Date() },
    { handoffOtpVerifiedAt: new Date() },
    { stockRestoredAt: new Date() },
    { paymentReviewRequired: true },
    { salesCountedAt: new Date() },
    { paymentStatus: "refunded" },
  ])
    assert.equal(refundKind(payment, { ...order, ...patch }), null);
  assert.equal(refundKind({ ...payment, refund }, order), null);
  assert.equal(refundKind({ ...payment, provider: "offline" }, order), null);
});
test("late and duplicate charges cannot be confused with the primary charge", () => {
  const exceptional = {
    ...payment,
    paystackRef: "extra",
    status: "review",
    reviewReason: "duplicate_payment",
  };
  assert.equal(
    refundKind(exceptional, { ...order, status: "delivered", paymentReviewRequired: true }),
    "duplicate",
  );
  assert.equal(
    refundKind(
      { ...exceptional, reviewReason: "late_payment" },
      { ...order, status: "cancelled", paymentRef: undefined, paymentStatus: "failed" },
    ),
    "late",
  );
  assert.equal(refundKind({ ...exceptional, paystackRef: "charge" }, order), null);
  assert.equal(
    refundKind({ ...exceptional, reviewReason: "charged_amount_mismatch" }, order),
    null,
  );
});
test("authorization requires fresh matching charge identity and actual charged amount including customer fee", () => {
  assert.deepEqual(verifiedRefundCharge(payment, order, charge, "test"), {
    transactionId: 123,
    amount: 10150,
    domain: "test",
  });
  for (const patch of [
    { id: undefined },
    { amount: 10000 },
    { reference: "other" },
    { currency: "USD" },
    { domain: "live" },
    { status: "pending" },
    { metadata: { orderId: "other" } },
  ])
    assert.equal(verifiedRefundCharge(payment, order, { ...charge, ...patch }, "test"), null);
});
test("only exact independently fetched provider refund evidence is accepted", () => {
  assert.deepEqual(refundEvidence(refund, evidence), { gatewayId: 234, state: "processed" });
  assert.deepEqual(
    refundEvidence(refund, { ...evidence, transaction: { id: 123 }, status: "processing" }),
    { gatewayId: 234, state: "processing" },
  );
  for (const patch of [
    { id: 0 },
    { transaction: 456 },
    { reference: "another" },
    { currency: "USD" },
    { amount: 10000 },
    { domain: "live" },
    { status: "success" },
    { amount: "10150" },
  ])
    assert.equal(refundEvidence(refund, { ...evidence, ...patch }), null);
  assert.equal(refundEvidence({ ...refund, gatewayId: 567 }, evidence), null);
});
test("processed refunds are never downgraded and pending acknowledgements are not completion", () => {
  for (const incoming of ["pending", "processing", "needs-attention", "failed", "processed"])
    assert.equal(nextRefundState("processed", incoming), "processed");
  assert.equal(nextRefundState("authorized", "pending"), "pending");
  assert.equal(nextRefundState("processing", "pending"), "processing");
  assert.equal(nextRefundState("needs-attention", "processed"), "processed");
});
test("only verified unpaid or completed tracked refunds settle other attempts", () => {
  assert.equal(settledAttempt({ status: "failed" }), true);
  assert.equal(settledAttempt({ status: "abandoned" }), true);
  assert.equal(settledAttempt({ status: "refunded", refund: { state: "processed" } }), true);
  for (const item of [
    { status: "pending" },
    { status: "success" },
    { status: "refunded" },
    { status: "review" },
    { status: "failed", reviewReason: "mismatch" },
  ])
    assert.equal(settledAttempt(item), false);
});
