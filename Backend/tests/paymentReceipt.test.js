import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { receiptEligible, makeReceipt } from "../utils/paymentReceipt.js";
import { paymentReceiptEmail } from "../services/emailTemplates.js";
import { renderReceiptDocument } from "../services/receiptDocument.js";
process.env.CLIENT_URL = "https://nriju.example";
const order = {
  _id: "order1",
  orderNumber: "NRJ-2026-12-0001",
  paymentMethod: "paystack",
  paymentStatus: "paid",
  paymentRef: "PAY-1",
  total: 157500,
  subtotal: 150000,
  vatAmount: 7500,
  items: [{ name: "Zobo", price: 150000, quantity: 1 }],
};
const payment = {
  _id: "pay1",
  order: "order1",
  provider: "paystack",
  status: "success",
  paystackRef: "PAY-1",
  amount: 157500,
  paidAt: "2026-12-01T09:00:00Z",
  channel: "card",
};
test("Paystack receipt requires matching verified reference, full amount and persisted payment date", () => {
  assert.ok(receiptEligible(order, payment));
  for (const change of [
    { status: "pending" },
    { paystackRef: "another" },
    { order: "another" },
    { amount: 100 },
    { paidAt: null },
    { paidAt: "bad date" },
  ])
    assert.equal(receiptEligible(order, { ...payment, ...change }), false);
  assert.equal(receiptEligible({ ...order, paymentStatus: "pending" }, payment), false);
  assert.equal(
    receiptEligible({ ...order, status: "delivered", paymentStatus: "unpaid" }, null),
    false,
  );
});
test("offline receipts require recorded collection, full amount and valid channel; reconciliation is not needed", () => {
  const p = {
    ...payment,
    provider: "offline",
    status: "collected",
    collectedAmount: order.total,
    channel: "cash",
  };
  for (const paymentMethod of ["pay_on_delivery", "pay_at_pickup"]) {
    const o = { ...order, paymentMethod, paymentStatus: "collected" };
    assert.ok(receiptEligible(o, p));
    assert.ok(
      receiptEligible({ ...o, paymentStatus: "reconciled" }, { ...p, status: "reconciled" }),
    );
    assert.equal(receiptEligible(o, { ...p, collectedAmount: 100 }), false);
    assert.equal(receiptEligible(o, { ...p, channel: "unknown" }), false);
  }
});
test("snapshot copies original selling prices and excludes internal costs and payment metadata", () => {
  const o = { ...order, items: [{ ...order.items[0], unitCost: 500, stockAllocations: [{}] }] };
  const r = makeReceipt(o, { ...payment, metadata: { secret: "abc" } }, "Test customer");
  o.items[0].price = 2;
  assert.equal(r.items[0].price, 150000);
  assert.equal(r.total, 157500);
  assert.equal(r.receiptNumber, "RCP-NRJ-2026-12-0001");
  assert.equal(r.items[0].unitCost, undefined);
  assert.equal(r.metadata, undefined);
});
test("receipt HTML and email escape names and preserve amount and order link", () => {
  const r = makeReceipt(
    { ...order, items: [{ name: "<script>alert(1)</script>", price: 150000, quantity: 1 }] },
    payment,
    "<img src=x>",
  );
  const email = paymentReceiptEmail(r, "<img src=x>");
  const html = renderReceiptDocument(r, { nonce: "demo", refunded: true });
  assert.ok(email.html.includes("/account/orders?order=order1"));
  assert.ok(email.text.includes("₦1,575.00"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(!html.includes("<img src=x>"));
  assert.match(html, /not proof that a refund has been processed/);
  assert.match(html, /Download receipt/);
  assert.match(html, /nonce="demo"/);
});

test("both receipt states embed the exact bundled PNG without external image requests", () => {
  const r = makeReceipt(order, payment, "Test customer");
  const png = readFileSync(
    new URL("../../client/public/assets/logos/nriju-transactional-logo.png", import.meta.url),
  );
  assert.equal(png.readUInt32BE(16), 1024);
  assert.equal(png.readUInt32BE(20), 319);
  for (const refunded of [false, true]) {
    const html = renderReceiptDocument(r, { refunded });
    const match = html.match(
      /<img class="brand" src="data:image\/png;base64,([^" ]+)" alt="Nriju"/,
    );
    assert.ok(match);
    assert.deepEqual(Buffer.from(match[1], "base64"), png);
    assert.doesNotMatch(html, /<div class="brand">|<img[^>]+src="https?:/);
  }
  const controller = readFileSync(
    new URL("../controllers/paymentReceiptController.js", import.meta.url),
    "utf8",
  );
  assert.match(controller, /default-src 'none'; img-src data:;/);
  assert.match(
    paymentReceiptEmail(r, "Test customer").html,
    /src="https:\/\/nriju\.example\/assets\/logos\/nriju-transactional-logo\.png"/,
  );
});
