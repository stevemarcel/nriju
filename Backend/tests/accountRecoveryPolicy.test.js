import test from "node:test";
import assert from "node:assert/strict";
import {
  canApprove,
  canRecommend,
  canClaim,
  canRequestInfo,
  canReleaseReview,
  availableStaffActions,
  canComplete,
  matchingTotpStep,
  totpAt,
  recoveryConfig,
} from "../utils/accountRecoveryPolicy.js";
const now = new Date("2026-11-30T12:00:00Z");
const proof = {
  user: "customer",
  verifiedAt: new Date(now - 10000),
  proofMethod: "password",
  reviewer: "reviewer",
  approver: "approver",
  noticeSentAt: new Date(now - 10000),
  holdUntil: new Date(now - 1000),
  expiresAt: new Date(+now + 10000),
};
test("review recommendation requires existing proof and assigned reviewer", () => {
  assert.equal(canRecommend({ ...proof, status: "under_review" }, "reviewer", "admin"), true);
  assert.equal(
    canRecommend({ ...proof, proofMethod: null, status: "under_review" }, "reviewer", "admin"),
    false,
  );
  assert.equal(canRecommend({ ...proof, status: "under_review" }, "someone", "admin"), false);
});
test("independent approval rejects reviewer and missing evidence", () => {
  assert.equal(
    canApprove({ ...proof, status: "awaiting_approval" }, "approver", "superAdmin"),
    true,
  );
  assert.equal(
    canApprove({ ...proof, status: "awaiting_approval" }, "reviewer", "superAdmin"),
    false,
  );
  assert.equal(
    canApprove(
      { ...proof, proofMethod: null, status: "awaiting_approval" },
      "approver",
      "superAdmin",
    ),
    false,
  );
});
test("completion requires accepted warning, elapsed hold, independent actors, unexpired request", () => {
  assert.equal(canComplete({ ...proof, status: "security_hold" }, now), true);
  for (const overrides of [
    { noticeSentAt: null },
    { holdUntil: null },
    { holdUntil: new Date(+now + 1) },
    { expiresAt: now },
    { approver: "reviewer" },
    { verifiedAt: null },
  ])
    assert.equal(canComplete({ ...proof, status: "security_hold", ...overrides }, now), false);
});
test("disputed, cancelled, awaiting notice and rejected cases cannot complete", () => {
  for (const status of ["disputed", "cancelled", "awaiting_notice", "rejected", "expired"])
    assert.equal(canComplete({ ...proof, status }, now), false);
});
test("RFC 6238 SHA1 reference vector (six digit truncation)", () => {
  const secret = Buffer.from("12345678901234567890").toString("hex");
  assert.equal(totpAt(secret, 1), "287082");
  assert.equal(matchingTotpStep(secret, "287082", 59000), 1);
  assert.equal(matchingTotpStep(secret, "287082", 300000), null);
});
test("invalid authenticator keys and codes fail closed", () => {
  assert.equal(matchingTotpStep("bad", "000000", 59000), null);
  assert.equal(matchingTotpStep("ab".repeat(20), "abc123", 59000), null);
});
test("hold configuration cannot be reduced below 24 hours", () => {
  const prior = process.env.ACCOUNT_RECOVERY_HOLD_HOURS;
  process.env.ACCOUNT_RECOVERY_HOLD_HOURS = "0";
  try {
    assert.throws(recoveryConfig, /ACCOUNT_RECOVERY_HOLD_HOURS/);
  } finally {
    if (prior === undefined) delete process.env.ACCOUNT_RECOVERY_HOLD_HOURS;
    else process.env.ACCOUNT_RECOVERY_HOLD_HOURS = prior;
  }
});

test("only regular Admins can claim and formally recommend", () => {
  const unassigned = { ...proof, reviewer: undefined, status: "pending_review" };
  assert.equal(canClaim(unassigned, "admin"), true);
  for (const role of ["superAdmin", "customer", "pickupStaff", undefined]) {
    assert.equal(canClaim(unassigned, role), false);
    assert.equal(canRecommend({ ...proof, status: "under_review" }, "reviewer", role), false);
  }
  assert.equal(
    canRecommend({ ...proof, status: "awaiting_customer_response" }, "reviewer", "admin"),
    false,
  );
});
test("only the Super Admin can grant independent final approval", () => {
  const record = { ...proof, status: "awaiting_approval" };
  assert.equal(canApprove(record, "approver", "admin"), false);
  assert.equal(canApprove(record, "approver", "superAdmin"), true);
  assert.equal(canApprove(record, "reviewer", "superAdmin"), false);
});
test("Super Admin can request information without taking ownership, including after recommendation", () => {
  for (const status of [
    "pending_review",
    "under_review",
    "awaiting_customer_response",
    "awaiting_approval",
  ]) {
    assert.equal(canRequestInfo({ ...proof, status }, "approver", "superAdmin"), true);
  }
  assert.equal(canRequestInfo({ ...proof, status: "under_review" }, "someone", "admin"), false);
  assert.equal(
    canRequestInfo({ ...proof, status: "awaiting_approval" }, "reviewer", "admin"),
    false,
  );
  assert.equal(
    canRequestInfo({ ...proof, status: "security_hold" }, "approver", "superAdmin"),
    false,
  );
});
test("legacy Super Admin self-assignment can be released only before final approval", () => {
  const record = { ...proof, reviewer: "approver", status: "awaiting_approval" };
  assert.equal(canReleaseReview(record, "approver", "superAdmin"), true);
  assert.equal(canReleaseReview(record, "another", "superAdmin"), false);
  assert.equal(canReleaseReview(record, "approver", "admin"), false);
  assert.equal(
    canReleaseReview({ ...record, status: "security_hold" }, "approver", "superAdmin"),
    false,
  );
});
test("server action list matches the single Super Admin workflow and excludes expired cases", () => {
  const record = { ...proof, status: "under_review", messages: [] };
  const admin = { _id: "reviewer", role: "admin" },
    superAdmin = { _id: "approver", role: "superAdmin" };
  assert.deepEqual(availableStaffActions(record, admin, now), [
    "request_info",
    "recommend",
    "reject",
  ]);
  assert.deepEqual(availableStaffActions(record, superAdmin, now), ["request_info", "reject"]);
  assert.deepEqual(
    availableStaffActions({ ...record, status: "awaiting_approval" }, superAdmin, now),
    ["request_info", "approve", "reject"],
  );
  assert.deepEqual(
    availableStaffActions(
      { ...record, status: "awaiting_approval", reviewer: "approver" },
      superAdmin,
      now,
    ),
    ["request_info", "release_review", "reject"],
  );
  assert.deepEqual(availableStaffActions({ ...record, expiresAt: now }, superAdmin, now), []);
});
