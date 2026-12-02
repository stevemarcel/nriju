import asyncHandler from "express-async-handler";
import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import Order from "../models/Order.js";
import { findReceipt } from "../services/paymentReceiptService.js";
import { renderReceiptPdf, renderRefundPdf } from "../services/receiptPdf.js";
import { renderReceiptDocument } from "../services/receiptDocument.js";
import { findRefundConfirmation } from "../services/refundConfirmationService.js";

// @DESCRIPTION View or download a verified payment receipt
// @ROUTE       GET /api/v1/orders/:id/receipt
// @ACCESS      Authenticated (order owner only)
const getPaymentReceipt = asyncHandler(async (req, res) => {
  // No admin override: receipts contain private financial information.
  const order =
    mongoose.isValidObjectId(req.params.id) &&
    (await Order.findOne({ _id: req.params.id, user: req.user._id }).lean());
  const receipt = order && (await findReceipt(order));
  if (!receipt)
    return res.status(404).set("Cache-Control", "no-store").json({
      success: false,
      message: "A verified payment receipt is not available for this order.",
    });
  const baseName = receipt.receiptNumber.replace(/[^a-zA-Z0-9_-]/g, "-");
  const refunded = order.status === "refunded" || order.paymentStatus === "refunded";
  res.set({
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
  if (req.query.download === "1") {
    let pdf;
    try {
      pdf = await renderReceiptPdf(receipt, { refunded });
    } catch (error) {
      // Do not log customer data or the receipt document.
      console.error("Receipt PDF generation failed:", error.code || error.name);
      return res.status(503).set("Retry-After", "10").json({
        success: false,
        message:
          "The PDF receipt is temporarily unavailable. Please try again or open the receipt to print it.",
      });
    }
    return res
      .set("Content-Disposition", `attachment; filename="${baseName}.pdf"`)
      .type("application/pdf")
      .send(pdf);
  }
  const nonce = randomBytes(18).toString("base64");
  res.set({
    "Content-Security-Policy": `default-src 'none'; img-src data:; connect-src 'self'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
    "Content-Disposition": `inline; filename="${baseName}.html"`,
  });
  return res.type("html").send(renderReceiptDocument(receipt, { nonce, refunded }));
});

// @DESCRIPTION Download a provider-verified refund confirmation
// @ROUTE       GET /api/v1/orders/:id/refunds/:reference/confirmation
// @ACCESS      Authenticated (order owner only)
const getRefundConfirmation = asyncHandler(async (req, res) => {
  res.set({
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
  const record = await findRefundConfirmation(req.params.id, req.user._id, req.params.reference);
  if (!record)
    return res.status(404).json({
      success: false,
      message: "A verified refund confirmation is not available.",
    });
  try {
    const pdf = await renderRefundPdf(record);
    return res
      .set("Content-Disposition", `attachment; filename="${record.reference}.pdf"`)
      .type("application/pdf")
      .send(pdf);
  } catch (error) {
    console.error("Refund PDF generation failed:", error.code || error.name);
    return res.status(503).set("Retry-After", "10").json({
      success: false,
      message: "The refund confirmation is temporarily unavailable. Please try again.",
    });
  }
});

export { getPaymentReceipt, getRefundConfirmation };
