import test from "node:test";
import assert from "node:assert/strict";
import {
  baseScope,
  codeStatus,
  paymentEligible,
  serializePickupOrder,
} from "../utils/pickupPolicy.js";
import { deriveHandoffOtp, issueHandoffOtp } from "../services/handoffOtpService.js";

test("staff scope is restricted to assigned locations; no assignments grants no access", () => {
  assert.deepEqual(baseScope({ role: "pickupStaff", pickupLocationIds: ["A", "B"] }), {
    deliveryMethod: "pickup",
    "pickupLocation.location": { $in: ["A", "B"] },
  });
  assert.deepEqual(baseScope({ role: "pickupStaff" })["pickupLocation.location"], { $in: [] });
  assert.deepEqual(baseScope({ role: "admin" }), { deliveryMethod: "pickup" });
  assert.deepEqual(baseScope({ role: "superAdmin" }), { deliveryMethod: "pickup" });
});
test("code validity is distinct from order status", () => {
  const now = Date.now();
  const order = {
    status: "ready_for_pickup",
    handoffOtpVersion: "version",
    handoffOtpExpiresAt: new Date(now + 10000),
    handoffOtpAttemptCount: 0,
  };
  assert.equal(codeStatus(order, now), "valid");
  assert.equal(codeStatus({ ...order, handoffOtpVersion: undefined }, now), "not_issued");
  assert.equal(codeStatus({ ...order, handoffOtpExpiresAt: new Date(now) }, now), "expired");
  assert.equal(codeStatus({ ...order, handoffOtpAttemptCount: 5 }, now), "locked");
  assert.equal(codeStatus({ ...order, handoffOtpVerifiedAt: new Date(now) }, now), "used");
});
test("payment branches permit only unpaid pay-at-pickup or confirmed prepaid", () => {
  assert.equal(paymentEligible({ paymentMethod: "pay_at_pickup", paymentStatus: "unpaid" }), true);
  assert.equal(
    paymentEligible({ paymentMethod: "pay_at_pickup", paymentStatus: "collected" }),
    false,
  );
  assert.equal(paymentEligible({ paymentMethod: "paystack", paymentStatus: "paid" }), true);
  assert.equal(paymentEligible({ paymentMethod: "paystack", paymentStatus: "pending" }), false);
  assert.equal(paymentEligible({ paymentMethod: "paystack", paymentStatus: "refunded" }), false);
});
test("staff response does not expose OTP version", () => {
  const safe = serializePickupOrder({
    handoffOtpVersion: "secret-version",
    handoffOtpExpiresAt: new Date(Date.now() + 10000),
    paymentMethod: "paystack",
    paymentStatus: "paid",
  });
  assert.equal(safe.codeStatus, "valid");
  assert.equal(Object.hasOwn(safe, "handoffOtpVersion"), false);
});
test("reissuing an OTP changes its value, expiration and attempt state", () => {
  const old = process.env.HANDOFF_OTP_SECRET;
  process.env.HANDOFF_OTP_SECRET = "test-only-key-not-a-real-secret";
  try {
    const order = { _id: "507f1f77bcf86cd799439011" };
    issueHandoffOtp(order, 15);
    const first = deriveHandoffOtp(order);
    assert.match(first, /^\d{6}$/);
    order.handoffOtpAttemptCount = 5;
    order.handoffOtpVerifiedAt = new Date();
    issueHandoffOtp(order, 15);
    assert.notEqual(deriveHandoffOtp(order), first);
    assert.equal(order.handoffOtpAttemptCount, 0);
    assert.equal(order.handoffOtpVerifiedAt, null);
    assert.ok(order.handoffOtpExpiresAt.getTime() > Date.now());
  } finally {
    if (old === undefined) delete process.env.HANDOFF_OTP_SECRET;
    else process.env.HANDOFF_OTP_SECRET = old;
  }
});

test("invalid dates and unrelated payment methods are not pickup eligible", () => {
  assert.equal(
    codeStatus({ handoffOtpVersion: "version", handoffOtpExpiresAt: "invalid" }),
    "expired",
  );
  assert.equal(paymentEligible({ paymentMethod: "pay_on_delivery", paymentStatus: "paid" }), false);
  assert.equal(paymentEligible({ paymentMethod: "card", paymentStatus: "paid" }), false);
});
