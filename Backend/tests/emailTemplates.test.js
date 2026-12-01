import test from "node:test";
import assert from "node:assert/strict";
import {
  renderEmail,
  ensureBrandedHtml,
  emailVerificationEmail,
  passwordResetEmail,
  passwordChangedEmail,
  orderStatusEmail,
  handoffCodeReissuedEmail,
  orderConfirmationEmail,
} from "../services/emailTemplates.js";
import { passwordErrorMessage, validPassword } from "../utils/authSecurity.js";

process.env.CLIENT_URL = "https://nriju.example/";
const link = "https://nriju.example/reset-password#token=" + "a".repeat(64);
const marker = "<!-- nriju-email-v1 -->";

test("reset email has branded action, exact fragment token, expiry, and text fallback", () => {
  const email = passwordResetEmail(link, "Test customer");
  assert.match(email.html, /#9a2b21/);
  assert.match(email.html, /role="presentation"/);
  assert.ok(email.html.includes(`href="${link}"`));
  assert.ok(email.text.includes(link));
  assert.match(email.html, /30 minutes/);
  assert.match(email.text, /only be used once/);
  assert.match(email.html, /Set new password/);
  assert.equal(ensureBrandedHtml(email), email.html);
  assert.doesNotMatch(email.html, /<script/);
  assert.ok(email.html.includes("https://nriju.example/assets/logos/nriju-transactional-logo.png"));
});
test("HTML escaping covers dynamic name, heading, paragraph, action label and URL query", () => {
  const value = '<img src=x onerror="alert(1)">';
  const email = renderEmail({
    subject: value,
    name: value,
    paragraphs: [value],
    details: value,
    notice: value,
    action: { url: "https://nriju.example/?a=1&b=2#token=abc", label: value },
  });
  assert.ok(!email.html.includes(value));
  assert.ok(email.html.includes("&lt;img"));
  assert.ok(email.html.includes("?a=1&amp;b=2#token=abc"));
  assert.ok(email.text.includes(value));
});
test("rejects non-web and credential-bearing action URLs", () => {
  for (const url of [
    "javascript:alert(1)",
    "data:text/html,test",
    "https://user:password@nriju.example",
    "//evil.example",
  ]) {
    assert.throws(
      () => renderEmail({ subject: "Test", action: { url, label: "Open" } }),
      /Invalid/,
    );
  }
});
test("legacy outbox body and original URL are preserved and not double-wrapped", () => {
  const legacy = `<p>Legacy message</p><a href="${link}">Open</a>`;
  const wrapped = ensureBrandedHtml({ subject: "Security notice", html: legacy });
  assert.ok(wrapped.includes(legacy));
  assert.equal(wrapped.split(marker).length, 2);
  assert.equal(ensureBrandedHtml({ subject: "Security notice", html: wrapped }), wrapped);
});
test("verification and password-change notices retain security guidance", () => {
  const verification = emailVerificationEmail(link, "Test");
  assert.match(verification.text, /12 hours/);
  assert.match(verification.text, /Only verify if you created/);
  assert.match(passwordChangedEmail("Test").text, /contact Nriju support/);
});
test("all order variants, review CTA, and handoff expiry are retained", () => {
  const order = { orderNumber: "NRJ-TEST", total: 150000 };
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
  ]) {
    const email = orderStatusEmail({ order, name: "Test", status, link: "/account/orders" });
    assert.ok(email.html.includes(marker));
    assert.ok(email.text.includes("NRJ-TEST"));
    assert.ok(email.text.includes("https://nriju.example/account/orders"));
  }
  const review = orderStatusEmail({
    order,
    status: "delivered",
    link: "/account/orders",
    reviewItems: [{ name: "Zobo" }],
  });
  assert.match(review.text, /Review your products/);
  assert.match(review.text, /Zobo/);
  const handoff = handoffCodeReissuedEmail({
    order,
    link: "/account/orders",
    expiresAt: "2026-12-01T10:00:00Z",
  });
  assert.match(handoff.text, /previous code no longer works/);
  assert.match(handoff.text, /WAT/);
  assert.match(handoff.text, /only after you receive/);
  assert.match(orderConfirmationEmail(order, "Test").text, /₦1,500/);
});
test("password rules unchanged and validation messages use ordinary language", () => {
  assert.equal(validPassword("a".repeat(14)), false);
  assert.equal(validPassword("a".repeat(15)), true);
  assert.equal(validPassword("a".repeat(72)), true);
  assert.equal(validPassword("a".repeat(73)), false);
  assert.equal(validPassword("é".repeat(37)), false);
  assert.match(passwordErrorMessage("short"), /15 characters/);
  assert.match(passwordErrorMessage("é".repeat(37)), /too long/);
  assert.doesNotMatch(passwordErrorMessage("é".repeat(37)), /bytes|UTF/);
});
