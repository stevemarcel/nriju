import test from "node:test";
import assert from "node:assert/strict";
import {
  keyBytes,
  encryptSeed,
  decryptSeed,
  newSeed,
  base32,
  newRecoveryCodes,
  recoveryHash,
  validRecoveryCode,
  freshGoogleAuth,
  matchesBinding,
} from "../utils/staffAuthenticatorCrypto.js";
import { matchingTotpStep, totpAt } from "../utils/accountRecoveryPolicy.js";
import { qrMatrix } from "../utils/staffQr.js";
const key = keyBytes("ab".repeat(32));
test("encryption is randomized and bound to staff identity", () => {
  const seed = newSeed(),
    first = encryptSeed(seed, "one", key),
    second = encryptSeed(seed, "one", key);
  assert.notEqual(first, second);
  assert.equal(decryptSeed(first, "one", key), seed);
  assert.throws(() => decryptSeed(first, "two", key));
  assert.throws(() => decryptSeed(first, "one", keyBytes("cd".repeat(32))));
  assert.throws(() => keyBytes("wrong"));
});
test("TOTP uses standard Base32 and RFC reference", () => {
  const hex = Buffer.from("12345678901234567890").toString("hex");
  assert.equal(base32(hex), "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  assert.equal(totpAt(hex, 1), "287082");
  assert.equal(matchingTotpStep(hex, "287082", 59000), 1);
  assert.equal(matchingTotpStep(hex, "not-a-code", 59000), null);
});
test("emergency codes are unique, normalized and bound to staff", () => {
  const codes = newRecoveryCodes();
  assert.equal(codes.length, 10);
  assert.equal(new Set(codes).size, 10);
  assert.ok(codes.every(validRecoveryCode));
  assert.equal(
    recoveryHash(codes[0], "staff-a"),
    recoveryHash(codes[0].replaceAll("-", "").toLowerCase(), "staff-a"),
  );
  assert.notEqual(recoveryHash(codes[0], "staff-a"), recoveryHash(codes[0], "staff-b"));
});
test("Google freshness fails closed", () => {
  const now = 1_800_000_000_000;
  assert.equal(freshGoogleAuth(now / 1000 - 60, now), true);
  for (const value of [undefined, null, "1800000000", now / 1000 - 301, now / 1000 + 31])
    assert.equal(freshGoogleAuth(value, now), false);
});
test("grant binding includes staff, session, version, purpose, resource, expiry", () => {
  const ctx = { user: { _id: "staff-a", sessionVersion: 3 }, sid: "jwt-digest" },
    date = new Date();
  const grant = {
    user: "staff-a",
    sid: ctx.sid,
    version: 3,
    purpose: "recovery:approve",
    resource: "request-a",
    expiresAt: new Date(+date + 1000),
  };
  assert.equal(matchesBinding(grant, ctx, "recovery:approve", "request-a", date), true);
  assert.equal(
    matchesBinding(grant, { ...ctx, sid: "other" }, "recovery:approve", "request-a", date),
    false,
  );
  assert.equal(
    matchesBinding(
      grant,
      { ...ctx, user: { ...ctx.user, sessionVersion: 4 } },
      "recovery:approve",
      "request-a",
      date,
    ),
    false,
  );
  assert.equal(matchesBinding(grant, ctx, "recovery:reject", "request-a", date), false);
  assert.equal(matchesBinding(grant, ctx, "recovery:approve", "request-b", date), false);
  assert.equal(
    matchesBinding(grant, ctx, "recovery:approve", "request-a", new Date(+date + 1001)),
    false,
  );
});
test("locally generated QR has a complete boolean matrix", () => {
  const uri =
    "otpauth://totp/Nriju%20Staff:admin%40example.com?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Nriju%20Staff&algorithm=SHA1&digits=6&period=30";
  const matrix = qrMatrix(uri);
  assert.ok(matrix.length >= 21);
  assert.ok(
    matrix.every((row) => row.length === matrix.length && row.every((x) => typeof x === "boolean")),
  );
  assert.ok(matrix[0].slice(0, 7).every(Boolean));
});
