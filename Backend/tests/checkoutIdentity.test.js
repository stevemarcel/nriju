import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  checkoutKey,
  checkoutIntent,
  checkoutFingerprint,
  assertMatchingCheckout,
  normalizeCheckoutItems,
} from "../utils/checkoutIdentity.js";
import { formatOrderNumber, orderMonth, orderSequence } from "../utils/orderNumber.js";
import { orderPublicView } from "../utils/orderPublicView.js";
import { checkoutRequestDigest } from "../../client/src/utils/checkoutAttempt.js";

const first = "abcdefabcdefabcdefabcdef";
const second = "000000000000000000000001";
const body = {
  deliveryMethod: "own",
  paymentMethod: "pay_on_delivery",
  items: [
    { productId: first, quantity: 2 },
    { productId: second, quantity: 1 },
  ],
  shippingAddress: {
    name: "Fixture",
    phone: "08000000000",
    line1: "Test street",
    city: "Lagos",
    state: "Lagos",
  },
  couponCode: "SAVE",
};
const digest = (payload) => checkoutFingerprint(checkoutIntent(payload));

test("checkout requires a UUID v4 key and normalizes its case", () => {
  const key = randomUUID();
  assert.equal(checkoutKey(key.toUpperCase()), key);
  for (const invalid of [undefined, "", "x", {}, [key], "00000000-0000-0000-0000-000000000000"]) {
    assert.throws(() => checkoutKey(invalid), { statusCode: 400 });
  }
});

test("equivalent cart order, duplicate items, coupon case and address whitespace have the same digest", () => {
  const equivalent = {
    ...body,
    items: [
      { product: second, quantity: 1 },
      { productId: first.toUpperCase(), quantity: 1 },
      { productId: first, quantity: 1 },
    ],
    shippingAddress: { ...body.shippingAddress, name: " Fixture ", line2: "" },
    couponCode: " save ",
    total: 1,
  };
  assert.equal(digest(body), digest(equivalent));
  assert.throws(
    () =>
      normalizeCheckoutItems([
        { productId: first, quantity: Number.MAX_SAFE_INTEGER },
        { productId: first, quantity: 1 },
      ]),
    { statusCode: 400 },
  );
});

test("different payment, delivery, coupon, quantities and addresses conflict with a claimed key", () => {
  const fingerprint = digest(body);
  assert.doesNotThrow(() =>
    assertMatchingCheckout({ checkoutFingerprint: fingerprint }, fingerprint),
  );
  for (const patch of [
    { paymentMethod: "paystack" },
    { deliveryMethod: "thirdparty" },
    { couponCode: "OTHER" },
    { items: [{ productId: first, quantity: 1 }] },
    { shippingAddress: { ...body.shippingAddress, line1: "Other street" } },
  ]) {
    assert.throws(
      () =>
        assertMatchingCheckout({ checkoutFingerprint: fingerprint }, digest({ ...body, ...patch })),
      { statusCode: 409 },
    );
  }
});

test("pickup digest includes location and fallback phone, not irrelevant delivery fields", () => {
  const pickup = {
    ...body,
    deliveryMethod: "pickup",
    paymentMethod: "pay_at_pickup",
    pickupLocationId: first,
  };
  assert.equal(
    digest(pickup),
    digest({ ...pickup, shippingAddress: { ...pickup.shippingAddress, line1: "Ignored" } }),
  );
  assert.notEqual(digest(pickup), digest({ ...pickup, pickupLocationId: second }));
  assert.notEqual(digest(pickup), digest({ ...pickup, shippingAddress: { phone: "09000000000" } }));
});

test("public order responses never expose checkout keys or request digests", () => {
  const result = orderPublicView({
    orderNumber: "NRJ-2026-12-0001",
    checkoutKey: randomUUID(),
    checkoutFingerprint: digest(body),
    items: [],
  });
  assert.deepEqual(result, { orderNumber: "NRJ-2026-12-0001", items: [] });
});

test("monthly order numbers use Lagos month boundaries and allow sequences beyond four digits", () => {
  assert.equal(orderMonth(new Date("2026-12-31T22:59:59Z")), "2026-12");
  assert.equal(orderMonth(new Date("2026-12-31T23:00:00Z")), "2027-01");
  assert.equal(formatOrderNumber("2026-12", 1), "NRJ-2026-12-0001");
  assert.equal(formatOrderNumber("2026-12", 10001), "NRJ-2026-12-10001");
  assert.equal(orderSequence("NRJ-2026-12-10000", "2026-12"), 10000);
  assert.equal(orderSequence("NRJ-2026-11-99999", "2026-12"), 0);
  assert.equal(orderSequence("NRJ-2026-12-fixture", "2026-12"), 0);
  assert.throws(() => formatOrderNumber("2026-12", 0));
});

test("browser digest is stable for equivalent checkout input and changes for new order details", async () => {
  const fingerprint = await checkoutRequestDigest(body);
  assert.equal(
    await checkoutRequestDigest({
      ...body,
      items: [...body.items].reverse(),
      couponCode: " save ",
    }),
    fingerprint,
  );
  assert.notEqual(await checkoutRequestDigest({ ...body, paymentMethod: "paystack" }), fingerprint);
  assert.notEqual(
    await checkoutRequestDigest({
      ...body,
      shippingAddress: { ...body.shippingAddress, line1: "Different" },
    }),
    fingerprint,
  );
});

test("simulated shared browser storage and locks preserve an attempt across concurrent submissions", async () => {
  const { withCheckoutLock, reserveCheckoutAttempt, readCheckoutAttempt, forgetCheckoutAttempt } =
    await import("../../client/src/utils/checkoutAttempt.js");
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const values = new Map();
  const queues = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: (key) => values.delete(key),
    },
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      locks: {
        request: (key, operation) => {
          const result = (queues.get(key) || Promise.resolve()).then(operation);
          queues.set(
            key,
            result.catch(() => {}),
          );
          return result;
        },
      },
    },
  });
  try {
    const submit = (payload = body) =>
      withCheckoutLock("customer-a", () => reserveCheckoutAttempt("customer-a", payload));
    const results = await Promise.all([submit(), submit(), submit()]);
    assert.ok(results.every((result) => result.key === results[0].key));
    assert.deepEqual(readCheckoutAttempt("customer-a"), results[0]);
    assert.equal(readCheckoutAttempt("customer-b"), null);
    assert.ok(![...values.values()].some((value) => value.includes("Test street")));
    await assert.rejects(submit({ ...body, paymentMethod: "paystack" }), /previous checkout/);
    await withCheckoutLock("customer-a", () => forgetCheckoutAttempt("customer-a"));
    assert.notEqual((await submit()).key, results[0].key);
  } finally {
    if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage);
    else delete globalThis.localStorage;
    if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
    else delete globalThis.navigator;
  }
});
