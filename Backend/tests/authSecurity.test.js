import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeEmail,
  validEmail,
  validPassword,
  validToken,
  hashToken,
  issueSecret,
  versionFilter,
  identityFilter,
  clientLink,
} from "../utils/authSecurity.js";

test("email normalization and syntax", () => {
  assert.equal(normalizeEmail("  USER@Example.com "), "user@example.com");
  assert.equal(normalizeEmail({}), "");
  assert.ok(validEmail("user+tag@example.com"));
  assert.ok(!validEmail("invalid"));
  assert.ok(!validEmail("a@b c.com"));
});
test("new-password length and bcrypt byte limit", () => {
  assert.ok(!validPassword("a".repeat(14)));
  assert.ok(validPassword("a".repeat(15)));
  assert.ok(validPassword("é".repeat(36)));
  assert.ok(!validPassword("é".repeat(37)));
});
test("one-time secret shape and digest", () => {
  const a = issueSecret();
  const b = issueSecret();
  assert.ok(validToken(a.raw));
  assert.equal(a.hash, hashToken(a.raw));
  assert.notEqual(a.hash, a.raw);
  assert.notEqual(a.raw, b.raw);
  assert.ok(!validToken("507f1f77bcf86cd799439011"));
});
test("legacy sessionVersion zero and explicit versions", () => {
  assert.deepEqual(versionFilter(0), {
    $or: [{ sessionVersion: 0 }, { sessionVersion: { $exists: false } }],
  });
  assert.deepEqual(identityFilter({ _id: "user" }, "old@example.com", 2), {
    _id: "user",
    email: "old@example.com",
    isActive: true,
    sessionVersion: 2,
  });
});
test("client link keeps the token out of the query string", () => {
  process.env.CLIENT_URL = "https://example.com/";
  const { raw } = issueSecret();
  const link = new URL(clientLink("/verify-email", raw));
  assert.equal(link.pathname, "/verify-email");
  assert.equal(link.search, "");
  assert.equal(new URLSearchParams(link.hash.slice(1)).get("token"), raw);
});
