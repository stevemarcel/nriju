import test from "node:test";
import assert from "node:assert/strict";
import { renderReceiptDocument } from "../services/receiptDocument.js";
import { renderReceiptPdf } from "../services/receiptPdf.js";

const receipt = {
  receiptNumber: "RCP-DEMO-001",
  orderNumber: "DEMO-001",
  customerName: "Adé <test>",
  paidAt: "2026-12-01T09:00:00Z",
  method: "Paystack · Card",
  reference: "DEMO-PAYMENT",
  currency: "NGN",
  items: [{ name: "Zobo", price: 150000, quantity: 2 }],
  subtotal: 300000,
  discount: 0,
  deliveryFee: 0,
  vatAmount: 0,
  total: 300000,
};

test("PDF markup contains original logo, amount and escaped data; excludes toolbar and scripts", () => {
  const html = renderReceiptDocument(receipt, { pdf: true, refunded: true });
  assert.match(html, /data:image\/png;base64,/);
  assert.match(html, /₦3,000\.00/);
  assert.match(html, /Adé &lt;test&gt;/);
  assert.match(html, /not proof that a refund has been processed/);
  assert.doesNotMatch(html, /<script|<div class="toolbar"/);
});

test("HTML view provides a single download button and in-place failure handling", () => {
  const html = renderReceiptDocument(receipt, { nonce: "test" });
  assert.match(html, /<button id="download" type="button">Download receipt<\/button>/);
  assert.doesNotMatch(html, /Print \/ Save PDF|href="\?download=1"/);
  assert.match(html, /fetch\(url,/);
  assert.match(html, /role="status"/);
  assert.match(html, /%PDF-/);
  assert.match(html, /nonce="test"/);
});

test(
  "Chromium produces a genuine PDF from the receipt template",
  { skip: process.env.RUN_RECEIPT_PDF_TESTS !== "1" },
  async () => {
    const pdf = await renderReceiptPdf(receipt);
    assert.equal(pdf.subarray(0, 5).toString("ascii"), "%PDF-");
    assert.ok(pdf.length > 1000);
  },
);
