import test from "node:test";
import assert from "node:assert/strict";
import { orderPublicView } from "../utils/orderPublicView.js";
test("public order payload retains sale price but strips acquisition costs and handoff internals", () => {
  const data = orderPublicView({
    handoffOtpVersion: "secret",
    deliveryEvidence: "internal",
    externalDeliveredBy: "actor",
    total: 1000,
    items: [
      { name: "Item", price: 1000, costOfGoodsSold: 300, stockAllocations: [{ unitCost: 300 }] },
    ],
  });
  assert.equal(data.total, 1000);
  assert.equal(data.items[0].price, 1000);
  for (const key of ["handoffOtpVersion", "deliveryEvidence", "externalDeliveredBy"])
    assert.equal(Object.hasOwn(data, key), false);
  for (const key of ["costOfGoodsSold", "stockAllocations"])
    assert.equal(Object.hasOwn(data.items[0], key), false);
});
