import test from "node:test";
import assert from "node:assert/strict";
import https from "node:https";
import { EventEmitter } from "node:events";
import {
  assessCharge,
  successfulDisposition,
  mayReleaseStock,
  paymentState,
  expectedDomain,
  assertPaystackConfiguration,
  paystackTestOnly,
} from "../utils/paystackPolicy.js";
import { paystackRequest } from "../services/paystackGateway.js";
import { makeReceipt } from "../utils/paymentReceipt.js";
import { renderReceiptDocument } from "../services/receiptDocument.js";
import { paymentReceiptEmail } from "../services/emailTemplates.js";
process.env.CLIENT_URL = "https://nriju.example";
const order = {
  _id: "order4",
  user: "customer1",
  orderNumber: "NRJ-2026-12-0004",
  total: 483750,
  subtotal: 450000,
  vatAmount: 33750,
  paymentMethod: "paystack",
  paymentStatus: "pending",
  status: "pending",
  items: [{ name: "Food", quantity: 1, price: 450000 }],
};
const payment = {
  _id: "pay4",
  order: "order4",
  paystackRef: "ref4",
  amount: 483750,
  status: "pending",
  provider: "paystack",
};
const gateway = {
  status: "success",
  reference: "ref4",
  domain: "test",
  currency: "NGN",
  amount: 501270,
  requested_amount: 483750,
  fees: 17520,
  paid_at: "2026-12-01T13:53:00Z",
  channel: "bank_transfer",
  metadata: { orderId: "order4", orderNumber: order.orderNumber, userId: order.user },
};
const assess = (patch = {}, orderPatch = {}, paymentPatch = {}) =>
  assessCharge(
    { ...payment, ...paymentPatch },
    { ...order, ...orderPatch },
    { ...gateway, ...patch },
    "test",
  );
test("actual fee-inclusive test payment values are accepted only when verified requested amount and fee agree", () => {
  const result = assess();
  assert.equal(result.status, "success");
  assert.equal(result.chargedAmount, 501270);
  assert.equal(result.gatewayFee, 17520);
  assert.equal(result.customerFee, 17520);
  assert.equal(result.requestedAmount, 483750);
});
test("merchant-absorbed fee is not added to customer receipt", () => {
  const result = assess({ amount: 483750, fees: 17256 });
  assert.equal(result.status, "success");
  assert.equal(result.customerFee, 0);
});
test("underpayment, unexplained excess, wrong requested amount or omitted fee evidence trigger review", () => {
  for (const patch of [
    { amount: 483749 },
    { amount: 501271 },
    { fees: 100 },
    { requested_amount: 480000 },
    { requested_amount: null },
    { fees: null },
    { amount: "501270" },
    { amount: 501270.5 },
    { fees: -1 },
  ])
    assert.equal(assess(patch).status, "review", JSON.stringify(patch));
});
test("wrong reference, order, customer, currency, domain, total, method or missing paid date trigger review", () => {
  for (const patch of [
    { reference: "other" },
    { domain: "live" },
    { currency: "USD" },
    { metadata: {} },
    { metadata: { orderId: "other" } },
    { metadata: { ...gateway.metadata, userId: "other" } },
    { paid_at: null },
  ])
    assert.equal(assess(patch).status, "review", JSON.stringify(patch));
  assert.equal(assess({}, { total: 1 }).status, "review");
  assert.equal(assess({}, { paymentMethod: "pay_at_pickup" }).status, "review");
  assert.equal(assess({}, {}, { amount: 1 }).status, "review");
  assert.equal(expectedDomain("sk_test_demo"), "test");
  assert.equal(expectedDomain("sk_live_demo", { PAYSTACK_TEST_ONLY: "true" }), null);
  assert.equal(expectedDomain("sk_live_demo", { PAYSTACK_TEST_ONLY: "false" }), "live");
  assert.equal(expectedDomain(""), null);
});
test("pending and processing are not failed, verified failed/abandoned are terminal unpaid, unknown statuses need review", () => {
  for (const status of ["pending", "ongoing", "processing", "queued"])
    assert.equal(assess({ status }).status, "pending");
  for (const status of ["failed", "abandoned"]) assert.equal(assess({ status }).status, status);
  assert.equal(assess({ status: "reversed" }).status, "review");
});
test("only active reserved order is confirmed; late and duplicate payment remain review cases", () => {
  assert.equal(successfulDisposition(payment, order), "confirm");
  assert.equal(
    successfulDisposition(payment, { ...order, status: "cancelled", stockRestoredAt: new Date() }),
    "late_payment",
  );
  assert.equal(
    successfulDisposition(payment, { ...order, paymentStatus: "paid", paymentRef: "other" }),
    "duplicate_payment",
  );
  assert.equal(
    successfulDisposition(
      { ...payment, status: "success" },
      { ...order, paymentStatus: "paid", paymentRef: "ref4", status: "confirmed" },
    ),
    "replay",
  );
  assert.equal(
    successfulDisposition(payment, { ...order, status: "preparing" }),
    "unexpected_order_state",
  );
});
test("stock release and new attempts require every previous attempt terminal and not under review", () => {
  assert.equal(mayReleaseStock([]), true);
  assert.equal(mayReleaseStock([{ status: "failed" }, { status: "abandoned" }]), true);
  for (const status of ["pending", "review", "success", "refunded"])
    assert.equal(mayReleaseStock([{ status }]), false);
  assert.equal(mayReleaseStock([{ status: "failed", reviewReason: "mismatch" }]), false);
});
test("review state takes precedence over fulfilment and paid states", () => {
  assert.equal(
    paymentState({ ...order, paymentReviewRequired: true, status: "cancelled" }),
    "review",
  );
  assert.equal(
    paymentState({ ...order, paymentStatus: "paid", paymentReviewRequired: true }),
    "review",
  );
  assert.equal(paymentState({ ...order, paymentStatus: "failed" }), "failed");
  assert.equal(paymentState({ ...order, status: "cancelled" }), "cancelled");
});
test("fee-aware receipt keeps order total and shows actual paid amount and test notice in HTML/PDF/email", () => {
  const facts = assess();
  const r = makeReceipt(
    { ...order, paymentStatus: "paid", paymentRef: "ref4" },
    { ...payment, ...facts, status: "success", gatewayDomain: "test", channel: "bank_transfer" },
    "Demo customer",
  );
  assert.equal(r.total, 483750);
  assert.equal(r.chargedAmount, 501270);
  assert.equal(r.customerFee, 17520);
  assert.equal(r.testMode, true);
  for (const html of [
    renderReceiptDocument(r),
    renderReceiptDocument(r, { pdf: true }),
    paymentReceiptEmail(r, "Demo customer").html,
  ]) {
    assert.match(html, /5,012\.70/);
    assert.match(html, /175\.20/);
    assert.match(html, /4,837\.50/);
    assert.match(html, /Test transaction/);
  }
});

test("test-only startup rejects live, malformed and missing production keys", () => {
  assert.equal(paystackTestOnly({}), true);
  assert.equal(paystackTestOnly({ PAYSTACK_TEST_ONLY: "false" }), false);
  assert.doesNotThrow(() => assertPaystackConfiguration({ NODE_ENV: "test" }));
  assert.doesNotThrow(() =>
    assertPaystackConfiguration({
      NODE_ENV: "production",
      PAYSTACK_TEST_ONLY: "true",
      PAYSTACK_SECRET_KEY: "sk_test_fixture",
      PAYSTACK_PUBLIC_KEY: "pk_test_fixture",
    }),
  );
  const invalid = ["", "sk_live_fixture", "sk_test_", "sk_test_bad key", "invalid"];
  for (const secret of invalid) {
    assert.throws(() =>
      assertPaystackConfiguration({ NODE_ENV: "production", PAYSTACK_SECRET_KEY: secret }),
    );
  }
  assert.throws(() => assertPaystackConfiguration({ PAYSTACK_SECRET_KEY: "sk_live_fixture" }));
  assert.throws(() => assertPaystackConfiguration({ PAYSTACK_PUBLIC_KEY: "pk_live_fixture" }));
  assert.throws(() => assertPaystackConfiguration({ PAYSTACK_TEST_ONLY: "yes" }));
  assert.doesNotThrow(() =>
    assertPaystackConfiguration({
      NODE_ENV: "production",
      PAYSTACK_TEST_ONLY: "false",
      PAYSTACK_SECRET_KEY: "sk_live_fixture",
      PAYSTACK_PUBLIC_KEY: "pk_live_fixture",
    }),
  );
});

test("test-only mode blocks live requests and evidence; disabling it preserves live support", async (t) => {
  const previousFlag = process.env.PAYSTACK_TEST_ONLY;
  const previousSecret = process.env.PAYSTACK_SECRET_KEY;
  // ! Stub the transport for both modes. Never contact Paystack in this regression test.
  const request = t.mock.method(https, "request", (options, callback) => {
    assert.equal(options.hostname, "api.paystack.co");
    assert.equal(options.headers.Authorization, "Bearer sk_live_fixture");
    const outgoing = new EventEmitter();
    outgoing.setTimeout = () => {};
    outgoing.end = () => {
      const response = new EventEmitter();
      response.setEncoding = () => {};
      callback(response);
      response.emit("data", JSON.stringify({ status: true }));
      response.emit("end");
    };
    return outgoing;
  });
  try {
    process.env.PAYSTACK_TEST_ONLY = "true";
    process.env.PAYSTACK_SECRET_KEY = "sk_live_fixture";
    assert.equal(expectedDomain(), null);
    assert.equal(
      assessCharge(payment, order, { ...gateway, domain: "live" }, "live").status,
      "review",
    );
    await assert.rejects(
      paystackRequest({ path: "/transaction/initialize", method: "POST" }),
      /test credentials/,
    );
    await assert.rejects(paystackRequest({ path: "/refund", method: "POST" }), /test credentials/);
    await assert.rejects(
      paystackRequest({ path: "/transaction/verify/fixture" }),
      /test credentials/,
    );
    assert.equal(request.mock.callCount(), 0);

    process.env.PAYSTACK_TEST_ONLY = "false";
    assert.equal(expectedDomain(), "live");
    assert.equal(
      assessCharge(payment, order, { ...gateway, domain: "live" }, "live").status,
      "success",
    );
    assert.deepEqual(await paystackRequest({ path: "/transaction/verify/fixture" }), {
      status: true,
    });
    assert.equal(request.mock.callCount(), 1);
  } finally {
    if (previousFlag === undefined) delete process.env.PAYSTACK_TEST_ONLY;
    else process.env.PAYSTACK_TEST_ONLY = previousFlag;
    if (previousSecret === undefined) delete process.env.PAYSTACK_SECRET_KEY;
    else process.env.PAYSTACK_SECRET_KEY = previousSecret;
  }
});
