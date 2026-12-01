import test from "node:test";
import assert from "node:assert/strict";
import {
  ORDER_STATUSES,
  COURIER_QUEUE_STATUSES,
  adminStatusOptions,
  adminFulfilmentActions,
  canAssignCourier,
  canStartDelivery,
  canRepairDeliveryStatus,
  canReissuePickupCode,
  fulfilmentPaymentEligible,
} from "../utils/orderFulfilmentPolicy.js";
import { paymentEligible } from "../utils/pickupPolicy.js";
const order = (status, patch = {}) => ({
  status,
  deliveryMethod: "own",
  paymentMethod: "paystack",
  paymentStatus: "paid",
  ...patch,
});
const offline = (status, patch = {}) =>
  order(status, { paymentMethod: "pay_on_delivery", paymentStatus: "unpaid", ...patch });
const pickup = (status, patch = {}) => order(status, { deliveryMethod: "pickup", ...patch });

test("paid own-fleet orders progress through packing and ready for delivery", () => {
  assert.deepEqual(adminStatusOptions(order("confirmed")), ["preparing", "ready_for_delivery"]);
  assert.deepEqual(adminStatusOptions(order("preparing")), ["ready_for_delivery"]);
  assert.ok(ORDER_STATUSES.includes("ready_for_delivery"));
  assert.ok(COURIER_QUEUE_STATUSES.includes("ready_for_delivery"));
  assert.equal(canAssignCourier(order("ready_for_delivery")), true);
  assert.equal(canStartDelivery(order("ready_for_delivery")), false);
  assert.equal(canStartDelivery(order("ready_for_delivery", { assignedCourier: "courier" })), true);
  assert.equal(canStartDelivery(order("confirmed", { assignedCourier: "courier" })), false);
  assert.equal(canStartDelivery(order("preparing", { assignedCourier: "courier" })), false);
});
test("unpaid pay-on-delivery orders may be packed, assigned and dispatched, not marked paid", () => {
  assert.ok(adminStatusOptions(offline("confirmed")).includes("ready_for_delivery"));
  assert.ok(adminStatusOptions(offline("preparing")).includes("ready_for_delivery"));
  assert.ok(canAssignCourier(offline("ready_for_delivery")));
  assert.ok(canStartDelivery(offline("ready_for_delivery", { assignedCourier: "courier" })));
  assert.equal(offline("ready_for_delivery").paymentStatus, "unpaid");
});
test("all delivery status options exclude pickup-only states; own-fleet handoff is not an admin override", () => {
  for (const status of ORDER_STATUSES)
    for (const method of ["own", "thirdparty"]) {
      const options = adminStatusOptions(order(status, { deliveryMethod: method }));
      assert.ok(!options.includes("ready_for_pickup"));
      assert.ok(!options.includes("picked_up"));
      if (method === "own") {
        assert.ok(!options.includes("on_the_way"));
        assert.ok(!options.includes("delivered"));
      }
    }
});
test("pickup path never exposes delivery statuses or courier assignment", () => {
  assert.deepEqual(adminStatusOptions(pickup("confirmed")), ["preparing", "ready_for_pickup"]);
  assert.ok(canReissuePickupCode(pickup("ready_for_pickup")));
  for (const status of ORDER_STATUSES) {
    const p = pickup(status);
    assert.equal(canAssignCourier(p), false);
    assert.equal(canStartDelivery(p), false);
    for (const s of ["ready_for_delivery", "on_the_way", "delivered", "picked_up"])
      assert.ok(!adminStatusOptions(p).includes(s));
  }
  const payAtPickup = pickup("confirmed", {
    paymentMethod: "pay_at_pickup",
    paymentStatus: "unpaid",
  });
  assert.ok(adminStatusOptions(payAtPickup).includes("ready_for_pickup"));
});
test("third-party delivery requires dispatch before completion and has no own-fleet assignment", () => {
  const third = (status) => order(status, { deliveryMethod: "thirdparty" });
  assert.deepEqual(adminStatusOptions(third("preparing")), ["ready_for_delivery"]);
  assert.deepEqual(adminStatusOptions(third("ready_for_delivery")), ["on_the_way"]);
  assert.deepEqual(adminStatusOptions(third("on_the_way")), ["delivered"]);
  assert.equal(canAssignCourier(third("ready_for_delivery")), false);
});
test("unpaid online or reviewed/refunded/released orders cannot be prepared or dispatched", () => {
  for (const patch of [
    { paymentStatus: "pending" },
    { paymentStatus: "failed" },
    { paymentReviewRequired: true },
    { paymentStatus: "refunded" },
    { stockRestoredAt: new Date() },
  ]) {
    assert.ok(!adminStatusOptions(order("confirmed", patch)).includes("ready_for_delivery"));
    assert.equal(canAssignCourier(order("ready_for_delivery", patch)), false);
    assert.equal(
      canStartDelivery(order("ready_for_delivery", { assignedCourier: "courier", ...patch })),
      false,
    );
  }
  assert.equal(
    fulfilmentPaymentEligible(offline("confirmed", { deliveryMethod: "pickup" })),
    false,
  );
  assert.equal(
    paymentEligible({
      paymentMethod: "paystack",
      paymentStatus: "paid",
      paymentReviewRequired: true,
    }),
    false,
  );
  assert.equal(
    paymentEligible({
      paymentMethod: "pay_at_pickup",
      paymentStatus: "unpaid",
      stockRestoredAt: new Date(),
    }),
    false,
  );
});
test("closed and in-transit orders cannot be reopened or reassigned", () => {
  for (const status of ["delivered", "picked_up", "cancelled", "refunded", "on_the_way"]) {
    assert.equal(canAssignCourier(order(status)), false);
    assert.ok(!adminStatusOptions(order(status)).includes("ready_for_delivery"));
  }
  assert.deepEqual(adminStatusOptions(order("pending", { paymentStatus: "pending" })), [
    "cancelled",
  ]);
  assert.ok(!adminStatusOptions(order("confirmed")).includes("cancelled"));
});
test("wrong legacy delivery readiness can be explicitly repaired only before handoff", () => {
  const legacy = order("ready_for_pickup");
  assert.equal(canRepairDeliveryStatus(legacy), true);
  assert.deepEqual(adminStatusOptions(legacy), ["ready_for_delivery"]);
  assert.equal(canReissuePickupCode(legacy), false);
  assert.equal(canRepairDeliveryStatus({ ...legacy, handoffOtpVerifiedAt: new Date() }), false);
  assert.equal(canRepairDeliveryStatus({ ...legacy, completedAt: new Date() }), false);
  assert.equal(canRepairDeliveryStatus({ ...legacy, stockRestoredAt: new Date() }), false);
  assert.equal(canRepairDeliveryStatus({ ...legacy, paymentReviewRequired: true }), false);
  assert.equal(adminFulfilmentActions(legacy).canRepairDeliveryStatus, true);
});

test("all five supported routes preserve eligibility through readiness; only own fleet dispatches by courier", () => {
  for (const [deliveryMethod, paymentMethod, paymentStatus, ready] of [
    ["own", "paystack", "paid", "ready_for_delivery"],
    ["own", "pay_on_delivery", "unpaid", "ready_for_delivery"],
    ["pickup", "paystack", "paid", "ready_for_pickup"],
    ["pickup", "pay_at_pickup", "unpaid", "ready_for_pickup"],
    ["thirdparty", "paystack", "paid", "ready_for_delivery"],
  ]) {
    const base = { deliveryMethod, paymentMethod, paymentStatus };
    assert.ok(adminStatusOptions(order("confirmed", base)).includes(ready));
    assert.ok(adminStatusOptions(order("preparing", base)).includes(ready));
    assert.equal(
      canStartDelivery(order(ready, { ...base, assignedCourier: "courier" })),
      deliveryMethod === "own",
    );
    assert.equal(canReissuePickupCode(order(ready, base)), deliveryMethod === "pickup");
    assert.equal(
      fulfilmentPaymentEligible(order(ready, { ...base, paymentReviewRequired: true })),
      false,
    );
  }
});
test("unsupported legacy payment methods and cross-method offline payments fail closed", () => {
  for (const patch of [
    { paymentMethod: "cash", paymentStatus: "unpaid" },
    { paymentMethod: "card" },
    { paymentMethod: "pay_on_delivery", deliveryMethod: "pickup", paymentStatus: "unpaid" },
    { paymentMethod: "pay_at_pickup", deliveryMethod: "own", paymentStatus: "unpaid" },
    { paymentMethod: "pay_on_delivery", deliveryMethod: "thirdparty", paymentStatus: "unpaid" },
  ])
    assert.equal(fulfilmentPaymentEligible(order("confirmed", patch)), false);
});
test("generic admin status action never fabricates a refund", () => {
  for (const status of ORDER_STATUSES)
    assert.ok(!adminStatusOptions(order(status)).includes("refunded"));
});
