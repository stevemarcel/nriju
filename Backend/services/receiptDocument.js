import { readFileSync } from "node:fs";
import { escapeHtml as e } from "./emailTemplates.js";
// Read the bundled original artwork once, without relying on cwd or a remote host.
const logo = `data:image/png;base64,${readFileSync(new URL("../../client/public/assets/logos/nriju-transactional-logo.png", import.meta.url)).toString("base64")}`;
const money = (kobo) =>
  new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 2,
  }).format(kobo / 100);
// ? Build the receipt totals, retaining the optional customer processing fee.
const getReceiptTotals = (r) => {
  // * Receipt totals in display order.
  const receiptTotals = [
    ["Subtotal", money(r.subtotal)],
    ["Discount", `−${money(r.discount)}`],
    ["Delivery", money(r.deliveryFee)],
    ["VAT", money(r.vatAmount)],
    ...(r.customerFee
      ? [
          ["Order total", money(r.total)],
          ["Payment processing fee", money(r.customerFee)],
        ]
      : []),
    ["Total paid", money(r.chargedAmount ?? r.total)],
  ];
  return receiptTotals;
};

// ? Render the same receipt data for the interactive HTML and print/PDF views.
export const renderReceiptDocument = (
  r,
  { nonce = "", refunded = false, pdf = false } = {},
) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(r.receiptNumber)} | Nriju</title><style>
*{box-sizing:border-box}body{margin:0;background:#f8f5f0;color:#29201e;font:15px/1.5 Arial,sans-serif}main{max-width:760px;margin:32px auto;padding:42px;background:white;border:1px solid #e7dfda}header{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #9a2b21;padding-bottom:24px;gap:16px}.brand{display:block;width:144px;height:auto;max-width:100%;flex-shrink:0}header>div{min-width:0;overflow-wrap:anywhere}small,.muted{color:#6c625f}h1{font-size:32px;line-height:1.1;letter-spacing:-1px;margin:28px 0 10px}.summary{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:18px 0;border-bottom:1px solid #e7dfda}.total{font-size:30px;font-weight:bold;color:#9a2b21}.meta{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin:26px 0;overflow-wrap:anywhere}.meta strong{display:block}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{padding:12px 4px;border-bottom:1px solid #e7dfda;text-align:left;overflow-wrap:anywhere}th{font-size:12px;color:#6c625f}td:last-child,th:last-child{text-align:right}td:nth-child(2),th:nth-child(2){text-align:center}.totals{margin:20px 0 30px auto;max-width:320px}.totals div{display:flex;justify-content:space-between;gap:10px;padding:5px 0}.totals .grand{border-top:2px solid #9a2b21;font-weight:bold;font-size:18px;padding-top:12px;margin-top:6px}footer{border-top:1px solid #e7dfda;padding-top:18px;font-size:12px;color:#6c625f}.notice{border-left:3px solid #9a2b21;background:#faf7f4;padding:12px}button{border:1px solid #9a2b21;background:#9a2b21;color:white;padding:10px 14px;border-radius:6px;font-weight:bold;cursor:pointer;text-decoration:none}button:disabled{opacity:.65;cursor:wait}button:hover:not(:disabled){background:#812219}button:focus-visible{outline:2px solid #9a2b21;outline-offset:3px}.toolbar{max-width:760px;margin:20px auto -16px;display:flex;justify-content:flex-end;gap:12px;align-items:center;padding:0 12px;flex-wrap:wrap}.download-status{font-size:13px;color:#9a2b21;flex-basis:100%;text-align:right;margin:0}.download-status:empty{display:none}@media(max-width:600px){.brand{width:112px}main{margin:24px 8px;padding:22px}.meta{grid-template-columns:1fr}.total{font-size:24px}th,td{font-size:12px}h1{font-size:27px}}@media print{@page{margin:14mm}body{background:white}main{margin:0;padding:0;border:none;max-width:none}.toolbar{display:none}tr,.summary,.meta,.totals{break-inside:avoid}thead{display:table-header-group}footer{break-inside:avoid}}
</style></head><body>${pdf ? "" : '<div class="toolbar"><button id="download" type="button">Download receipt</button><p id="download-status" class="download-status" role="status" aria-live="polite"></p></div>'}<main><header><img class="brand" src="${logo}" alt="Nriju" width="1024" height="319"><div style="text-align:right"><small>PAYMENT RECEIPT</small><br><strong>${e(r.receiptNumber)}</strong></div></header><h1>Payment receipt</h1><p class="muted">Original record of payment · ${e(r.currency)}</p><div class="summary"><div><small>AMOUNT PAID</small><div class="total">${e(money(r.chargedAmount ?? r.total))}</div></div><strong>Payment received</strong></div>${r.testMode ? '<p class="notice">Test transaction - no real money was debited.</p>' : ""}${refunded ? '<p class="notice">This order is marked refunded. This document records the original payment only; it is not proof that a refund has been processed.</p>' : ""}<div class="meta"><div><small>Customer</small><strong>${e(r.customerName)}</strong></div><div><small>Order number</small><strong>${e(r.orderNumber)}</strong></div><div><small>Paid at (WAT)</small><strong>${e(new Date(r.paidAt).toLocaleString("en-NG", { timeZone: "Africa/Lagos" }))}</strong></div><div><small>Payment method</small><strong>${e(r.method)}</strong></div><div><small>Payment reference</small><strong>${e(r.reference)}</strong></div></div><table><colgroup><col style="width:45%"><col style="width:13%"><col style="width:21%"><col style="width:21%"></colgroup><thead><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>${r.items.map((i) => `<tr><td>${e(i.name)}</td><td>${e(i.quantity)}</td><td>${e(money(i.price))}</td><td>${e(money(i.quantity * i.price))}</td></tr>`).join("")}</tbody></table><div class="totals">${getReceiptTotals(
  r,
)
  .map(
    ([label, value]) =>
      `<div${label === "Total paid" ? ' class="grand"' : ""}><span>${e(label)}</span><span>${e(value)}</span></div>`,
  )
  .join(
    "",
  )}</div><footer>Thank you for shopping with Nriju.<br>Keep this receipt for your records. This is a payment receipt, not a separate tax invoice or refund confirmation.</footer></main>${
  pdf
    ? ""
    : `<script nonce="${e(nonce)}">const button = document.getElementById('download');
const status = document.getElementById('download-status');
button.addEventListener('click', async () => {
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  button.textContent = 'Preparing PDF…';
  status.textContent = '';
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('download', '1');
    const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', redirect: 'error' });
    if (!response.ok || response.headers.get('content-type')?.split(';')[0].trim() !== 'application/pdf') throw new Error('PDF unavailable');
    const blob = await response.blob();
    if (await blob.slice(0, 5).text() !== '%PDF-') throw new Error('Invalid PDF');
    const filename = response.headers.get('content-disposition')?.match(/filename="([a-zA-Z0-9_-]+[.]pdf)"/)?.[1] || 'Nriju-receipt.pdf';
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
  } catch {
    status.textContent = 'Unable to download your receipt right now. Please try again. You can still use your browser’s print option.';
  } finally {
    button.disabled = false;
    button.removeAttribute('aria-busy');
    button.textContent = 'Download receipt';
  }
});</script>`
}</body></html>`;
