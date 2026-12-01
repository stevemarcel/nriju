import asyncHandler from "express-async-handler";
import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import Order from "../models/Order.js";
import { findReceipt } from "../services/paymentReceiptService.js";
import { renderReceiptDocument } from "../services/receiptDocument.js";

export const getPaymentReceipt = asyncHandler(async (req, res) => {
  // No admin override: receipts contain private financial information.
  const order =
    mongoose.isValidObjectId(req.params.id) &&
    (await Order.findOne({ _id: req.params.id, user: req.user._id }).lean());
  const receipt = order && (await findReceipt(order));
  if (!receipt)
    return res
      .status(404)
      .set("Cache-Control", "no-store")
      .json({
        success: false,
        message: "A verified payment receipt is not available for this order.",
      });
  const nonce = randomBytes(18).toString("base64");
  const download = req.query.download === "1";
  const filename = `${receipt.receiptNumber.replace(/[^a-zA-Z0-9_-]/g, "-")}.html`;
  res.set({
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": `default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
    "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${filename}"`,
  });
  res
    .type("html")
    .send(
      renderReceiptDocument(receipt, {
        nonce,
        refunded: order.status === "refunded" || order.paymentStatus === "refunded",
      }),
    );
});
