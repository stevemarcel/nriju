import test from "node:test";
import assert from "node:assert/strict";
import {
  recoveryActivity,
  staffActivity,
  accountActivity,
  receiptActivity,
  recipientName,
} from "../utils/securityActivity.js";

test("missing and blank recipient names use a nonempty provider-safe fallback", () => {
  for (const value of [undefined, null, "", "   ", 7])
    assert.equal(recipientName(value), "Nriju account holder");
  assert.equal(recipientName("  Ada  "), "Ada");
});
test("recovery activity contains only an allowlisted summary, reference and status", () => {
  const record = {
    _id: "request",
    user: "customer",
    reference: "NRJ-RCV-TEST",
    status: "awaiting_notice",
    oldEmail: "secret@example.test",
    newEmail: "another@example.test",
    trackingHash: "private",
    approvalNote: "private note",
  };
  const entry = recoveryActivity(record, "approved", "staff", "superAdmin", "awaiting_approval");
  assert.equal(entry.user, "staff");
  assert.equal(entry.actorRole, "superAdmin");
  assert.equal(entry.entity, "account_recovery");
  assert.equal(entry.actionType, "status_toggle");
  assert.deepEqual(entry.changes, [
    { field: "status", from: "awaiting_approval", to: "awaiting_notice" },
  ]);
  assert.doesNotMatch(JSON.stringify(entry), /example\.test|private/);
});
test("authenticator audit projection excludes credentials and low-level grants", () => {
  const user = {
    _id: "staff",
    role: "admin",
    password: "secret",
    staffAuthenticator: { encryptedSecret: "secret", recoveryHashes: ["secret"] },
  };
  assert.equal(staffActivity(user, "verification_consumed"), null);
  assert.equal(staffActivity(user, "authenticator_enrolled").actionType, "create");
  assert.doesNotMatch(JSON.stringify(staffActivity(user, "emergency_code_used")), /secret/);
  assert.doesNotMatch(
    JSON.stringify(accountActivity(user, "password.reset", "Account password reset.")),
    /secret/,
  );
});
test("receipt issuance is a system event without payment credentials or item data", () => {
  const result = receiptActivity(
    {
      _id: "receipt",
      snapshot: { receiptNumber: "RCP-ORDER", reference: "private payment reference" },
    },
    { user: "customer", orderNumber: "ORDER" },
  );
  assert.equal(result.actorRole, "system");
  assert.equal(result.entity, "payment_receipt");
  assert.equal(result.entityId, "receipt");
  assert.doesNotMatch(JSON.stringify(result), /private payment reference/);
});
