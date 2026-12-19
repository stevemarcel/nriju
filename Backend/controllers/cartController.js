import mongoose from "mongoose";
import Category from "../models/Category.js";
import asyncHandler from "express-async-handler";
import Product from "../models/Product.js";
import Cart from "../models/Cart.js";
import { PUBLIC_PRODUCT_FIELDS, publicProductSummary } from "../utils/format.js";
import { computeAvailableStock } from "../services/inventoryService.js";

// ? Normalize a cart item product identifier.
const productIdOf = (item) => String(item.product?._id ?? item.product ?? "");

// ? Load or create the account cart.
const getOrCreateCart = async (userId) => {
  try {
    return await Cart.findOneAndUpdate(
      { user: userId },
      { $setOnInsert: { user: userId, items: [] } },
      { upsert: true, returnDocument: "after", timestamps: false },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    return Cart.findOne({ user: userId });
  }
};

// ? Raise a request error with its HTTP status.
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
// ? Reject invalid cart quantities.
const validateQuantity = (quantity) => {
  if (!Number.isSafeInteger(quantity) || quantity <= 0)
    fail(400, "Quantity must be a positive whole number.");
};
// ? Load an available product for a cart mutation.
const availableProduct = async (id, session) => {
  if (typeof id !== "string" || !mongoose.isValidObjectId(id)) fail(400, "Invalid product ID.");
  const product = await Product.findOne({ _id: id, isActive: true }).session(session);
  if (
    !product ||
    !(await Category.exists({ _id: product.category, isActive: true }).session(session))
  )
    fail(404, "Product not found");
  const available = await computeAvailableStock(product._id, session);
  if (available <= 0) fail(409, "Product is out of stock");
  return { product, available };
};

// ? Serialize cart mutations in a transaction.
const mutateCart = async (userId, work) => {
  await getOrCreateCart(userId);
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const cart = await Cart.findOne({ user: userId }).session(session);
      await work(cart, session);
      // Force the entire cart snapshot to participate in write conflict detection.
      cart.markModified("items");
      await cart.save({ session });
    });
  } finally {
    await session.endSession();
  }
};

// ? Project available cart items for the customer response.
const publicCartItems = async (cart) => {
  await cart.populate({
    path: "items.product",
    select: PUBLIC_PRODUCT_FIELDS,
    match: { isActive: true },
  });
  const categoryIds = await Category.find({ isActive: true }).distinct("_id");
  const active = new Set(categoryIds.map(String));
  return cart.items
    .filter((item) => item.product && active.has(String(item.product.category)))
    .map((item) => ({
      ...item.toObject(),
      product: publicProductSummary(item.product),
    }));
};

// @DESCRIPTION Get current user's cart
// @ROUTE       GET /api/v1/cart
// @ACCESS      Authenticated (verified account)
const getCart = asyncHandler(async (req, res) => {
  const cart = await getOrCreateCart(req.user._id);
  res.json({ success: true, data: await publicCartItems(cart) });
});

// @DESCRIPTION Add or update an item in the cart
// @ROUTE       POST /api/v1/cart/items
// @ACCESS      Authenticated (verified account)
const addToCart = asyncHandler(async (req, res) => {
  const { productId, quantity = 1 } = req.body;
  validateQuantity(quantity);
  await mutateCart(req.user._id, async (cart, session) => {
    const { product, available } = await availableProduct(productId, session);
    const existing = cart.items.find((item) => productIdOf(item) === String(product._id));
    const qty = Math.min(quantity, available);
    const snapshot = {
      product: product._id,
      name: product.name,
      price: product.price,
      image: product.images[0] || "",
      unit: product.unit,
      categoryId: product.category,
      quantity: existing ? Math.min(existing.quantity + qty, available) : qty,
      maxAvailable: available,
    };
    if (existing) Object.assign(existing, snapshot);
    else cart.items.push(snapshot);
  });
  const cart = await getOrCreateCart(req.user._id);
  res.json({ success: true, data: await publicCartItems(cart) });
});

// @DESCRIPTION Merge a guest cart into the current account
// @ROUTE       POST /api/v1/cart/merge
// @ACCESS      Authenticated (verified account)
const mergeCart = asyncHandler(async (req, res) => {
  const { items } = req.body;
  if (!Array.isArray(items) || items.length > 200) fail(400, "Invalid guest cart.");
  for (const item of items) {
    validateQuantity(item?.quantity);
    if (typeof item.productId !== "string" || !mongoose.isValidObjectId(item.productId))
      fail(400, "Invalid product ID.");
  }
  await mutateCart(req.user._id, async (cart, session) => {
    for (const { productId, quantity } of items) {
      let entry;
      try {
        entry = await availableProduct(productId, session);
      } catch (error) {
        if ([404, 409].includes(error.status)) continue;
        throw error;
      }
      const { product, available } = entry;
      const existing = cart.items.find((item) => productIdOf(item) === String(product._id));
      const snapshot = {
        product: product._id,
        name: product.name,
        price: product.price,
        image: product.images[0] || "",
        unit: product.unit,
        categoryId: product.category,
        quantity: Math.min(Math.max(existing?.quantity || 0, quantity), available),
        maxAvailable: available,
      };
      if (existing) Object.assign(existing, snapshot);
      else cart.items.push(snapshot);
    }
  });
  const cart = await getOrCreateCart(req.user._id);
  res.json({ success: true, data: await publicCartItems(cart) });
});

// @DESCRIPTION Update cart item quantity
// @ROUTE       PUT /api/v1/cart/items/:productId
// @ACCESS      Authenticated (verified account)
const updateCartItem = asyncHandler(async (req, res) => {
  const { quantity } = req.body;
  const { productId } = req.params;
  validateQuantity(quantity);
  await mutateCart(req.user._id, async (cart, session) => {
    const { product, available } = await availableProduct(productId, session);
    const item = cart.items.find((i) => productIdOf(i) === String(product._id));
    if (!item) fail(404, "Item not in cart");
    item.quantity = Math.min(quantity, available);
    item.maxAvailable = available;
  });
  const cart = await getOrCreateCart(req.user._id);
  res.json({ success: true, data: await publicCartItems(cart) });
});

// @DESCRIPTION Remove an item from the cart
// @ROUTE       DELETE /api/v1/cart/items/:productId
// @ACCESS      Authenticated (verified account)
const removeCartItem = asyncHandler(async (req, res) => {
  const { productId } = req.params;

  await mutateCart(req.user._id, async (cart) => {
    cart.items = cart.items.filter((i) => productIdOf(i) !== productId);
  });
  const cart = await getOrCreateCart(req.user._id);
  res.json({ success: true, data: await publicCartItems(cart) });
});

// @DESCRIPTION Clear the entire cart
// @ROUTE       DELETE /api/v1/cart
// @ACCESS      Authenticated (verified account)
const clearCart = asyncHandler(async (req, res) => {
  await mutateCart(req.user._id, async (cart) => {
    cart.items = [];
  });
  res.json({ success: true, data: [] });
});

export { getCart, addToCart, mergeCart, updateCartItem, removeCartItem, clearCart };
