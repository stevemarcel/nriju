// Shared transactional-email design. Inline styles and presentation tables work
// without a website stylesheet, remote fonts, images or JavaScript.
const BRAND = {
  primary: "#9a2b21",
  dark: "#270a0a",
  cream: "#fffaf3",
  muted: "#716565",
  border: "#eaded8",
  yellow: "#fcbb31",
};
const MARKER = "<!-- nriju-email-v1 -->";
export const escapeHtml = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const safeUrl = (value) => {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
    throw new Error("Invalid email action URL");
  // ! Preserve the original fragment token and encoded characters exactly.
  return String(value);
};
const siteLink = (path) => `${String(process.env.CLIENT_URL || "").replace(/\/$/, "")}${path}`;
const helpLink = () => {
  try {
    return safeUrl(siteLink("/help"));
  } catch {
    return null;
  }
};
const paragraph = (value) =>
  `<p style="margin:0 0 16px;font-size:15px;line-height:24px;color:${BRAND.dark};overflow-wrap:anywhere;">${escapeHtml(value)}</p>`;
const button = ({ url, label }) =>
  `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0;width:auto;max-width:100%;"><tr><td bgcolor="${BRAND.primary}" style="border-radius:6px;mso-padding-alt:15px 24px;"><a href="${escapeHtml(safeUrl(url))}" style="display:inline-block;padding:15px 24px;background:${BRAND.primary};border:1px solid ${BRAND.primary};border-radius:6px;color:#ffffff;font-size:15px;font-weight:bold;text-decoration:none;line-height:20px;mso-padding-alt:0;">${escapeHtml(label)}</a></td></tr></table>`;
const callout = (value) =>
  `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:22px 0;"><tr><td style="padding:12px 16px;border-left:3px solid ${BRAND.primary};background:#faf7f4;color:${BRAND.dark};font-size:14px;line-height:22px;overflow-wrap:anywhere;">${escapeHtml(value)}</td></tr></table>`;
const detailRows = (rows = []) =>
  rows.length
    ? `<table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:20px 0;">${rows.map(([label, value]) => `<tr><td style="padding:12px 0;border-bottom:1px solid ${BRAND.border};font-size:14px;color:${BRAND.muted};vertical-align:top;">${escapeHtml(label)}</td><td align="right" style="padding:12px 0 12px 16px;border-bottom:1px solid ${BRAND.border};font-size:14px;color:${BRAND.dark};font-weight:bold;overflow-wrap:anywhere;">${escapeHtml(value)}</td></tr>`).join("")}</table>`
    : "";

const shell = ({ heading, eyebrow, preheader, content }) => {
  const help = helpLink();
  // First-party logo, with readable alt text if the recipient blocks images.
  const logo =
    help && new URL(help).protocol === "https:"
      ? siteLink("/assets/logos/nriju-transactional-logo.png")
      : null;
  const brand = logo
    ? `<img src="${escapeHtml(logo)}" alt="Nriju" width="112" height="35" style="display:block;border:0;color:${BRAND.primary};font-size:28px;font-weight:bold;">`
    : `<span style="font-weight:bold;font-size:20px;color:${BRAND.primary};">Nriju</span>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escapeHtml(heading)}</title></head><body style="margin:0;padding:0;background:#ffffff;font-family:Arial,Helvetica,sans-serif;color:${BRAND.dark};-webkit-text-size-adjust:100%;">${MARKER}
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(preheader || heading)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff"><tr><td align="center" style="padding:40px 24px;">
<!--[if mso]><table role="presentation" width="560" align="center" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
<tr><td style="padding:0 0 24px;border-bottom:2px solid ${BRAND.primary};">${brand}</td></tr>
<tr><td style="padding:34px 0 30px;">
<p style="margin:0 0 10px;font-size:11px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:${BRAND.primary};">${escapeHtml(eyebrow)}</p>
<h1 style="margin:0 0 24px;font-size:30px;line-height:36px;letter-spacing:-0.8px;color:${BRAND.dark};overflow-wrap:anywhere;">${escapeHtml(heading)}</h1>${content}
<p style="margin:28px 0 0;color:${BRAND.muted};font-size:14px;line-height:22px;">Thank you,<br><strong style="color:${BRAND.dark};">The Nriju team</strong></p>
</td></tr><tr><td style="border-top:1px solid ${BRAND.border};padding:20px 0 0;color:${BRAND.muted};font-size:12px;line-height:19px;">Nriju &nbsp;|&nbsp; ${help ? `<a href="${escapeHtml(help)}" style="color:${BRAND.primary};text-decoration:underline;">Help centre</a>` : "Customer support"}<br>This message relates to your Nriju account or transaction.</td></tr>
</table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>`;
};

export const renderEmail = ({
  subject,
  heading = subject,
  eyebrow = "Nriju account security",
  preheader,
  name,
  paragraphs = [],
  details,
  rows = [],
  summary,
  action,
  notice,
  fallback = Boolean(action),
}) => {
  const greeting = name ? `Hi ${name},` : "";
  const url = action ? safeUrl(action.url) : null;
  const linkFallback =
    fallback && url
      ? `<p style="margin:20px 0 0;font-size:12px;line-height:19px;color:${BRAND.muted};">If the button does not work, copy and paste this link into your browser:<br><a href="${escapeHtml(url)}" style="color:${BRAND.primary};word-break:break-all;overflow-wrap:anywhere;">${escapeHtml(url)}</a></p>`
      : "";
  return {
    subject,
    html: shell({
      heading,
      eyebrow,
      preheader,
      content: `${greeting ? paragraph(greeting) : ""}${paragraphs.map(paragraph).join("")}${details ? callout(details) : ""}${summary ? `<p style="margin:22px 0 8px;font-size:12px;font-weight:bold;color:${BRAND.muted};text-transform:uppercase;letter-spacing:1px;">${escapeHtml(summary.label)}</p><p style="margin:0 0 22px;font-size:34px;line-height:40px;font-weight:bold;color:${BRAND.primary};">${escapeHtml(summary.value)}</p>` : ""}${detailRows(rows)}${action ? button(action) : ""}${notice ? callout(notice) : ""}${linkFallback}`,
    }),
    text: [
      heading,
      greeting,
      ...paragraphs,
      details,
      summary && `${summary.label}: ${summary.value}`,
      ...rows.map(([label, value]) => `${label}: ${value}`),
      action && `${action.label}: ${url}`,
      notice,
      "Warm regards,\nThe Nriju team",
      helpLink() && `Need help? ${helpLink()}`,
    ]
      .filter(Boolean)
      .join("\n\n"),
  };
};

// Messages already in the outbox before deployment retain their exact content
// and links. Only the outer layout is added; no parsing or token rewriting.
export const ensureBrandedHtml = ({ subject, html, text }) =>
  typeof html === "string" && html.includes(MARKER)
    ? html
    : shell({
        heading: subject,
        eyebrow: "Nriju update",
        content: `<div style="font-size:15px;line-height:24px;overflow-wrap:anywhere;">${html || paragraph(text)}</div>`,
      });

export const emailVerificationEmail = (verifyUrl, name) =>
  renderEmail({
    subject: "Verify your Nriju account",
    heading: "Confirm your email address",
    name,
    preheader: "Verify your email to activate your Nriju account.",
    paragraphs: ["Welcome to Nriju! Confirm your email address to finish setting up your account."],
    details: "This verification link expires in 12 hours.",
    action: { url: verifyUrl, label: "Verify my email" },
    notice: "Only verify if you created this account. If you did not, you can ignore this email.",
  });

export const passwordResetEmail = (resetUrl, name) =>
  renderEmail({
    subject: "Reset your Nriju password",
    heading: "Set a new password",
    name,
    preheader: "Your secure password link is available for 30 minutes.",
    paragraphs: [
      "We received a request to set or reset the password for your Nriju account. Use the button below to choose a new password and secure your account.",
    ],
    details: "Valid for 30 minutes · Can only be used once",
    action: { url: resetUrl, label: "Set new password" },
    notice:
      "Didn't request this? You can ignore this email. Your password will stay the same unless the link is used. Never share this link or your password with anyone.",
  });

export const passwordChangedEmail = (name) =>
  renderEmail({
    subject: "Your Nriju password was changed",
    heading: "Your password has been updated",
    name,
    preheader: "A security update for your Nriju account.",
    paragraphs: [
      "Your Nriju account password was changed successfully. Previous sign-in sessions are no longer valid.",
    ],
    notice: "Didn't make this change? Reset your password immediately and contact Nriju support.",
  });

const ORDER_EMAIL_COPY = {
  received: {
    subject: "received",
    heading: "We received your order",
    message: "We will confirm it shortly.",
  },
  confirmed: {
    subject: "confirmed",
    heading: "Your order is confirmed",
    message: "We will start preparing your order soon.",
  },
  ready_for_delivery: {
    subject: "ready for delivery",
    heading: "Your order is ready for delivery",
    message:
      "Your order has been packed and is awaiting dispatch. We will notify you when it is on the way.",
  },
  ready_for_pickup: {
    subject: "ready for pickup",
    heading: "Your order is ready",
    message: "Your order is ready for pickup.",
  },
  on_the_way: {
    subject: "on the way",
    heading: "Your order is on the way",
    message: "Your order has left us and is on the way to you.",
  },
  delivered: {
    subject: "delivered",
    heading: "Your order was delivered",
    message: "Your order has been delivered.",
  },
  picked_up: {
    subject: "picked up",
    heading: "Your order was picked up",
    message: "Your pickup is complete.",
  },
  cancelled: {
    subject: "cancelled",
    heading: "Your order was cancelled",
    message: "Your order has been cancelled. Contact us if you need help.",
  },
  refunded: {
    subject: "refunded",
    heading: "Your order was refunded",
    message:
      "Your order has been marked refunded. Contact support if you need confirmation of the funds returned.",
  },
};
export const orderStatusEmail = ({ order, name, status, link, reviewItems = [] }) => {
  const copy = ORDER_EMAIL_COPY[status] || ORDER_EMAIL_COPY.received;
  const review = reviewItems.length
    ? `Tell us what you thought of ${reviewItems.length === 1 ? reviewItems[0].name : `the ${reviewItems.length} products in this order`}.`
    : null;
  return renderEmail({
    subject: `Order ${order.orderNumber} ${copy.subject}`,
    heading: copy.heading,
    eyebrow: "Your Nriju order",
    name,
    paragraphs: [copy.message, ...(review ? [review] : [])],
    rows: [
      ["Order reference", order.orderNumber],
      ...(Number.isSafeInteger(order.total) ? [["Order total", money(order.total)]] : []),
      ...(order.deliveryMethod
        ? [["Fulfilment", order.deliveryMethod === "pickup" ? "Pickup" : "Delivery"]]
        : []),
      ...(status === "ready_for_pickup" && order.pickupLocation?.name
        ? [
            ["Pickup location", order.pickupLocation.name],
            [
              "Address",
              [
                order.pickupLocation.addressLine,
                order.pickupLocation.city,
                order.pickupLocation.state,
              ]
                .filter(Boolean)
                .join(", "),
            ],
          ]
        : []),
    ],
    action: { url: siteLink(link), label: review ? "Review your products" : "View your order" },
  });
};
export const handoffCodeReissuedEmail = ({
  order,
  name,
  link,
  expiresAt,
  issuerLabel = "Your courier",
}) => {
  const expiry = new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  }).format(new Date(expiresAt));
  return renderEmail({
    subject: `New handoff code for ${order.orderNumber}`,
    heading: "A new handoff code is available",
    eyebrow: "Your Nriju order",
    name,
    paragraphs: [
      `${issuerLabel} issued a new handoff code for order ${order.orderNumber}. The previous code no longer works.`,
      "Open your order to view the new code.",
    ],
    details: `Expires ${expiry} (WAT)`,
    action: { url: siteLink(link), label: "View your order" },
    notice: "Share the code only after you receive your order and complete any payment due.",
  });
};
export const orderConfirmationEmail = (order, name) =>
  renderEmail({
    subject: `Order ${order.orderNumber} confirmed - Nriju`,
    heading: "We received your order",
    eyebrow: "Your Nriju order",
    name,
    paragraphs: [`Your order ${order.orderNumber} has been received.`],
    details: `Total: ₦${(order.total / 100).toLocaleString("en-NG")}`,
  });

const money = (kobo) =>
  `₦${(kobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const paymentReceiptEmail = (receipt, name) =>
  renderEmail({
    subject: `Payment receipt - ${receipt.orderNumber}`,
    heading: "Payment received",
    eyebrow: "Nriju payment receipt",
    name,
    preheader: `Receipt ${receipt.receiptNumber} for your confirmed payment.`,
    paragraphs: ["Thank you for your payment. Keep this receipt for your records."],
    ...(receipt.testMode ? { notice: "Test transaction - no real money was debited." } : {}),
    summary: { label: "Total paid", value: money(receipt.chargedAmount ?? receipt.total) },
    rows: [
      ["Receipt number", receipt.receiptNumber],
      ["Order number", receipt.orderNumber],
      [
        "Payment date",
        new Date(receipt.paidAt).toLocaleString("en-NG", { timeZone: "Africa/Lagos" }) + " WAT",
      ],
      ["Payment method", receipt.method],
      ["Payment reference", receipt.reference],
      ...receipt.items.map((item) => [
        `${item.quantity} × ${item.name}`,
        money(item.quantity * item.price),
      ]),
      ["Subtotal", money(receipt.subtotal)],
      ["Discount", `−${money(receipt.discount)}`],
      ["Delivery", money(receipt.deliveryFee)],
      ["VAT", money(receipt.vatAmount)],
      ...(receipt.customerFee
        ? [
            ["Order total", money(receipt.total)],
            ["Payment processing fee", money(receipt.customerFee)],
          ]
        : []),
      ["Total paid", money(receipt.chargedAmount ?? receipt.total)],
    ],
    action: {
      url: siteLink(`/account/orders?order=${receipt.orderId}`),
      label: "View or download receipt",
    },
    fallback: false,
  });
