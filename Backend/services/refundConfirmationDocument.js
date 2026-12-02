import { readFileSync } from "node:fs";
import { escapeHtml as e } from "./emailTemplates.js";

const logo = `data:image/png;base64,${readFileSync(new URL("../../client/public/assets/logos/nriju-transactional-logo.png", import.meta.url)).toString("base64")}`;
const kinds = {
  primary: "Original order payment",
  duplicate: "Duplicate charge",
  late: "Late charge",
};

export const renderRefundConfirmation = (record) => {
  const amount = new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: record.currency,
    minimumFractionDigits: 2,
  }).format(record.amount / 100);
  const verifiedAt = new Date(record.verifiedAt).toLocaleString("en-NG", {
    timeZone: "Africa/Lagos",
  });
  const details = [
    ["Order number", record.orderNumber],
    ["Original charge reference", record.paymentReference],
    ["Refund reference", record.reference],
    ["Provider refund ID", record.providerRefundId],
    ["Refund type", kinds[record.kind]],
    ["Verified at (WAT)", verifiedAt],
    ["Payment environment", record.domain === "test" ? "Test" : "Live"],
  ];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${e(record.reference)} | Nriju</title><style>
  @page{margin:16mm}*{box-sizing:border-box}body{margin:0;font:14px/1.5 Arial,sans-serif;color:#29201e;background:white}main{max-width:760px;margin:auto}header{display:flex;justify-content:space-between;align-items:center;gap:16px;border-bottom:2px solid #9a2b21;padding-bottom:22px}header img{width:144px;height:auto}header div{text-align:right;overflow-wrap:anywhere}h1{font-size:30px;line-height:1.1;margin:28px 0 8px}.muted,small{color:#6c625f}.summary{padding:20px 0;border-bottom:1px solid #e7dfda;display:flex;justify-content:space-between;align-items:center;gap:12px}.amount{font-size:30px;font-weight:bold;color:#9a2b21}.status{font-weight:bold;color:#166534}.notice{background:#faf7f4;border-left:3px solid #9a2b21;padding:12px;margin:20px 0}.details{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin:24px 0;overflow-wrap:anywhere}.details strong{display:block}footer{border-top:1px solid #e7dfda;padding-top:18px;color:#6c625f;font-size:12px}.details,.summary,.notice,footer{break-inside:avoid}
  </style></head><body><main><header><img src="${logo}" alt="Nriju" width="1024" height="319"><div><small>REFUND CONFIRMATION</small><br><strong>${e(record.reference)}</strong></div></header><h1>Refund confirmation</h1><p class="muted">Verified Paystack refund record | NGN</p><div class="summary"><div><small>AMOUNT REFUNDED</small><div class="amount">${e(amount)}</div></div><span class="status">Processed by Paystack</span></div>${record.domain === "test" ? '<p class="notice"><strong>TEST MODE</strong> - No real money was refunded.</p>' : ""}<div class="details">${details.map(([label, value]) => `<div><small>${e(label)}</small><strong>${e(value)}</strong></div>`).join("")}</div><p class="notice">This confirms provider processing, not the date funds reached your bank account. Your bank may need additional time to credit the refund.</p><footer>Keep this document with your original payment receipt. It is a refund confirmation, not a tax credit note or a statement of bank settlement.</footer></main></body></html>`;
};
