// Generates local sample HTML only. Never sends email or reads real accounts.
import { mkdir, writeFile, copyFile } from "node:fs/promises";
import path from "node:path";
import {
  renderEmail,
  emailVerificationEmail,
  passwordResetEmail,
  passwordChangedEmail,
  orderStatusEmail,
  handoffCodeReissuedEmail,
  orderConfirmationEmail,
  paymentReceiptEmail,
  escapeHtml,
} from "../services/emailTemplates.js";
import { renderReceiptDocument } from "../services/receiptDocument.js";
const dest = path.resolve(process.argv[2] || "email-previews");
await mkdir(dest, { recursive: true });
process.env.CLIENT_URL = "https://nriju.example";
const name = "Ada Okafor",
  base = process.env.CLIENT_URL,
  token = "DEMO-NOT-A-REAL-TOKEN",
  link = (p) => `${base}${p}#token=${token}`;
const order = {
  _id: "demo-order",
  orderNumber: "NRJ-2026-12-0001",
  total: 1727500,
  deliveryMethod: "pickup",
  pickupLocation: {
    name: "Nriju pickup point",
    addressLine: "Example Road",
    city: "Ikeja",
    state: "Lagos",
  },
};
const entries = [];
const add = (group, id, title, email) => entries.push({ group, id, title, email });
add(
  "Account security",
  "email-verification",
  "Verify account email",
  emailVerificationEmail(link("/verify-email"), name),
);
add(
  "Account security",
  "password-reset",
  "Set or reset password",
  passwordResetEmail(link("/reset-password"), name),
);
add("Account security", "password-changed", "Password changed", passwordChangedEmail(name));
for (const side of ["old", "new"]) {
  const subject =
    side === "old" ? "Approve your Nriju email change" : "Verify your new Nriju email";
  add(
    "Email change",
    `email-change-${side}`,
    side === "old" ? "Current inbox approval" : "New inbox confirmation",
    renderEmail({
      subject,
      heading: side === "old" ? "Approve your email change" : "Confirm your new email address",
      paragraphs: [
        "A request was made to change the Nriju account email from ada@example.com to ada.new@example.com.",
        "Your current email stays active until both addresses confirm the change.",
      ],
      details: "Both inboxes must approve within 30 minutes.",
      action: { url: link("/confirm-email-change"), label: "Review and confirm email change" },
      notice:
        "Confirm only if you personally requested this change. If unexpected, do not approve; secure your account and contact Nriju support.",
    }),
  );
}
add(
  "Email change",
  "email-change-completed",
  "Email change completed",
  renderEmail({
    subject: "Your Nriju account email changed",
    heading: "Your email address has changed",
    paragraphs: [
      "Your Nriju account email has been updated. Previous sessions have been invalidated.",
    ],
  }),
);
const recovery = (id, subject, paragraphs, url, label) =>
  add(
    "Support-assisted account recovery",
    id,
    subject,
    renderEmail({
      subject,
      eyebrow: "Nriju account recovery",
      paragraphs,
      ...(url ? { action: { url, label } } : {}),
    }),
  );
recovery(
  "recovery-verify",
  "Verify your Nriju recovery request",
  [
    "You requested Nriju account recovery (NRJ-REC-DEMO). Confirm this new email within 30 minutes. Keep the link private; it also lets you track your request. If unexpected, ignore it.",
  ],
  link("/account-recovery/status"),
  "Verify and track request",
);
recovery("recovery-information", "Nriju recovery needs your response", [
  "Support has requested information for NRJ-REC-DEMO. Reopen your private original tracking link to respond. Do not send passwords or security codes.",
]);
recovery(
  "recovery-old-warning",
  "Important: Nriju account recovery requested",
  [
    "A recovery request (NRJ-REC-DEMO) was approved. Your email will remain unchanged for at least 48 hours after this notice is sent. If you did not request this, stop the recovery using the link.",
  ],
  link("/account-recovery/dispute"),
  "Report unauthorized recovery",
);
recovery("recovery-approved", "Nriju recovery approved", [
  "Your request NRJ-REC-DEMO was approved. The security hold will start after the warning email is accepted. Check your private tracking link for updates.",
]);
recovery("recovery-rejected", "Nriju recovery request closed", [
  "Your request NRJ-REC-DEMO was closed without changing the account. Contact support with your reference if necessary.",
]);
recovery("recovery-completed-old", "Nriju account recovery completed", [
  "Your account recovery is complete. The account email and prior credentials have been changed.",
]);
recovery(
  "recovery-completed-new",
  "Set your new Nriju password",
  ["Your account recovery is complete. Request a new password using your new email address."],
  `${base}/forgot-password`,
  "Set a new password",
);
for (const [id, message] of [
  ["staff-enrolled", "Your staff authenticator was enrolled"],
  ["staff-replaced", "Your staff authenticator was replaced"],
  ["staff-code-used", "An emergency authenticator recovery code was used"],
  ["staff-codes-regenerated", "Your staff emergency codes were regenerated"],
])
  add(
    "Staff security",
    id,
    message,
    renderEmail({
      subject: "Nriju staff security update",
      eyebrow: "Nriju staff security",
      name,
      paragraphs: [message],
      notice: "Contact Nriju support immediately if this change was unexpected.",
    }),
  );
for (const status of [
  "received",
  "confirmed",
  "ready_for_delivery",
  "ready_for_pickup",
  "on_the_way",
  "delivered",
  "picked_up",
  "cancelled",
  "refunded",
])
  add(
    "Orders and fulfilment",
    `order-${status}`,
    `Order ${status.replaceAll("_", " ")}`,
    orderStatusEmail({
      order: {
        ...order,
        deliveryMethod: ["ready_for_delivery", "on_the_way", "delivered"].includes(status)
          ? "own"
          : "pickup",
      },
      name,
      status,
      link: "/account/orders?order=demo-order",
    }),
  );
for (const status of ["delivered", "picked_up"])
  add(
    "Orders and fulfilment",
    `review-${status}`,
    `${status.replaceAll("_", " ")} with review invitation`,
    orderStatusEmail({
      order,
      name,
      status,
      link: "/account/orders?order=demo-order&action=review",
      reviewItems: [{ name: "Zobo" }, { name: "Goat stew" }],
    }),
  );
for (const [id, issuerLabel] of [
  ["pickup", "Nriju pickup staff"],
  ["delivery", "Your courier"],
])
  add(
    "Orders and fulfilment",
    `handoff-${id}`,
    `New ${id} code`,
    handoffCodeReissuedEmail({
      order,
      name,
      link: "/account/orders?order=demo-order",
      expiresAt: "2026-12-01T15:00:00Z",
      issuerLabel,
    }),
  );
const receipt = {
  orderId: "demo-order",
  receiptNumber: `RCP-${order.orderNumber}`,
  orderNumber: order.orderNumber,
  customerName: name,
  paidAt: "2026-12-01T09:00:00Z",
  method: "Paystack · Card",
  reference: "DEMO-PAYMENT",
  items: [
    { name: "Goat stew", quantity: 2, price: 650000 },
    { name: "Zobo", quantity: 3, price: 100000 },
  ],
  subtotal: 1600000,
  discount: 100000,
  deliveryFee: 115000,
  vatAmount: 112500,
  total: 1727500,
  currency: "NGN",
};
// Example values sum to the recorded total. All are fabricated for preview.
for (const [id, method] of [
  ["online", "Paystack · Card"],
  ["pickup", "Cash"],
  ["delivery", "POS card payment"],
])
  add(
    "Payment receipts",
    `receipt-${id}`,
    `Payment receipt — ${id}`,
    paymentReceiptEmail({ ...receipt, method }, name),
  );
add(
  "Newsletter",
  "newsletter-subscription",
  "Subscription confirmation",
  renderEmail({
    subject: "You're subscribed to Nriju!",
    heading: "You're on the list!",
    eyebrow: "Welcome to Nriju",
    paragraphs: [
      "Thanks for subscribing to Nriju. Look out for our latest dishes, seasonal specials and exclusive deals.",
    ],
  }),
);
add(
  "Legacy helper (not an additional active event)",
  "order-confirmation-helper",
  "Order confirmation helper",
  orderConfirmationEmail(order, name),
);
await copyFile(
  path.resolve("client/public/assets/logos/nriju-transactional-logo.png"),
  path.join(dest, "nriju-logo.png"),
);
for (const { id, email } of entries) {
  await writeFile(
    path.join(dest, `${id}.html`),
    email.html.replaceAll(`${base}/assets/logos/nriju-transactional-logo.png`, "nriju-logo.png"),
  );
  await writeFile(path.join(dest, `${id}.txt`), email.text);
}
await writeFile(
  path.join(dest, "receipt-document.html"),
  renderReceiptDocument(receipt, { nonce: "preview-only" }),
);
await writeFile(
  path.join(dest, "receipt-document-refunded.html"),
  renderReceiptDocument(receipt, { nonce: "preview-only", refunded: true }),
);
const groups = [...new Set(entries.map((x) => x.group))];
await writeFile(
  path.join(dest, "index.html"),
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Nriju email catalogue</title><style>body{background:#faf8f5;color:#281b18;font:15px/1.6 Arial,sans-serif;margin:0}main{max-width:960px;padding:40px 24px;margin:auto}h1{font-size:34px;letter-spacing:-1px}h2{font-size:18px;color:#9a2b21;margin:30px 0 10px}.row{display:flex;gap:12px;align-items:center;justify-content:space-between;border-bottom:1px solid #e9e1dc;padding:12px 0}.group{background:#fff;padding:14px 22px;border:1px solid #e9e1dc;border-radius:8px}a{color:#9a2b21;font-weight:bold;text-decoration:none}a:hover{text-decoration:underline}small{color:#716565}img{width:112px}nav{border-top:2px solid #9a2b21;margin-top:24px;padding-top:20px}.links{white-space:nowrap}@media(max-width:500px){.row{display:block}.links{display:block}}</style><main><img src="nriju-logo.png" alt="Nriju"><nav><small>TRANSACTIONAL COMMUNICATIONS</small><h1>Email &amp; receipt catalogue</h1><p>${entries.length} email samples, each with HTML and plain-text versions. All values and links are demonstration data. No messages are sent.</p><p><a href="receipt-document.html">View sample receipt document</a> · <a href="receipt-document-refunded.html">Original receipt for refunded order</a></p>${groups
    .map(
      (group) =>
        `<h2>${escapeHtml(group)}</h2><div class="group">${entries
          .filter((x) => x.group === group)
          .map(
            (x) =>
              `<div class="row"><span>${escapeHtml(x.title)}<br><small>${escapeHtml(x.email.subject)}</small></span><span class="links"><a href="${x.id}.html">HTML</a> &nbsp; <a href="${x.id}.txt">Text</a></span></div>`,
          )
          .join("")}</div>`,
    )
    .join(
      "",
    )}</nav><p><small>Scheduled review reminders and preparing updates remain in-app notifications; the completion emails can include a review invitation. Some copy is representative of dynamic recovery messages. The legacy helper is shown for completeness.</small></p></main></html>`,
);
console.log(`Wrote ${entries.length} email previews and 2 receipt documents to ${dest}`);
