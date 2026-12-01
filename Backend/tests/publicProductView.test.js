import test from "node:test";
import assert from "node:assert/strict";
import {
  PUBLIC_PRODUCT_FIELDS,
  publicProductSummary,
  adminProductSummary,
} from "../utils/format.js";

const product = {
  _id: "item",
  name: "Test food",
  price: 5000,
  compareAtPrice: 6000,
  costPrice: 2000,
  unitCost: 2000,
  supplier: "Internal supplier",
  profitMargin: 60,
  createdBy: "Internal actor",
  category: { _id: "category", name: "Food" },
  stock: 8,
  productType: "packaged",
  images: ["photo.webp"],
};

test("public product summaries expose selling prices but not costing or sourcing fields", () => {
  const data = publicProductSummary(product);
  assert.equal(data.price, 5000);
  assert.equal(data.compareAtPrice, 6000);
  assert.equal(data.stock, 8);
  assert.deepEqual(data.category, product.category);
  for (const key of ["costPrice", "unitCost", "supplier", "profitMargin", "createdBy"]) {
    assert.equal(Object.hasOwn(data, key), false);
    assert.equal(PUBLIC_PRODUCT_FIELDS.split(" ").includes(key), false);
  }
  assert.deepEqual(Object.keys(data).sort(), PUBLIC_PRODUCT_FIELDS.split(" ").sort());
});

test("admin product summaries retain actual and unknown acquisition costs", () => {
  assert.equal(adminProductSummary(product).costPrice, 2000);
  assert.equal(adminProductSummary({ ...product, costPrice: null }).costPrice, null);
  assert.equal(adminProductSummary(product).price, 5000);
});
