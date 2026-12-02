import test from "node:test";
import assert from "node:assert/strict";
import { makeRefundConfirmation, validRefundReference } from "../utils/refundConfirmation.js";
import { renderRefundConfirmation } from "../services/refundConfirmationDocument.js";
import { renderRefundPdf } from "../services/receiptPdf.js";

const paymentId = "0123456789abcdef01234567";
const reference = `NRJ-RF-${paymentId}`;
const processedAt = "2026-12-01T09:00:00.000Z";
const history = {
  reference,
  amount: 10150,
  kind: "duplicate",
  state: "processed",
  domain: "test",
  processedAt,
};
const order = {
  _id: "order",
  orderNumber: "NRJ-2026-12-0001",
  refunds: [history],
  status: "confirmed",
  paymentStatus: "paid",
};
const payment = {
  _id: paymentId,
  order: "order",
  provider: "paystack",
  status: "refunded",
  paystackRef: "charge<&>",
  chargedAmount: 10150,
  gatewayDomain: "test",
  refund: { ...history, gatewayId: 100, transactionId: 200, authorizedBy: "secret-actor" },
};

test("a verified duplicate refund yields an isolated customer document without changing the order", () => {
  const result = makeRefundConfirmation(order, payment);
  assert.deepEqual(result, {
    reference,
    orderNumber: order.orderNumber,
    paymentReference: payment.paystackRef,
    amount: 10150,
    currency: "NGN",
    kind: "duplicate",
    domain: "test",
    verifiedAt: processedAt,
    providerRefundId: 100,
  });
  assert.equal(order.status, "confirmed");
  assert.equal(order.paymentStatus, "paid");
});

test("pending refunds, missing evidence and mismatching records never produce confirmations", () => {
  for (const change of [
    { state: "pending" },
    { gatewayId: null },
    { transactionId: 0 },
    { amount: 1 },
    { domain: "live" },
    { processedAt: null },
    { reference: "wrong" },
  ]) {
    assert.equal(
      makeRefundConfirmation(order, { ...payment, refund: { ...payment.refund, ...change } }),
      null,
    );
  }
  assert.equal(makeRefundConfirmation({ ...order, refunds: [] }, payment), null);
  assert.equal(makeRefundConfirmation({ ...order, _id: "other" }, payment), null);
  assert.equal(
    makeRefundConfirmation({ ...order, refunds: [{ ...history, amount: 1 }] }, payment),
    null,
  );
  assert.equal(makeRefundConfirmation(order, { ...payment, status: "success" }), null);
  assert.equal(makeRefundConfirmation(order, null), null);
  assert.equal(validRefundReference(reference), true);
  assert.equal(validRefundReference("NRJ-RF-../../test"), false);
});

test("confirmation template escapes references, labels test mode and distinguishes processing from bank credit", () => {
  const html = renderRefundConfirmation(makeRefundConfirmation(order, payment));
  assert.match(html, /data:image\/png;base64,/);
  assert.match(html, /₦101\.50/);
  assert.match(html, /charge&lt;&amp;&gt;/);
  assert.match(html, /TEST MODE/);
  assert.match(html, /Duplicate charge/);
  assert.match(html, /not a tax credit note/);
  assert.match(html, /not the date funds reached your bank account/);
  assert.doesNotMatch(html, /<script|secret-actor/);
});

test(
  "Chromium produces a genuine refund confirmation PDF",
  { skip: process.env.RUN_RECEIPT_PDF_TESTS !== "1" },
  async () => {
    const pdf = await renderRefundPdf(makeRefundConfirmation(order, payment));
    assert.equal(pdf.subarray(0, 5).toString("ascii"), "%PDF-");
    assert.ok(pdf.length > 1000);
  },
);
