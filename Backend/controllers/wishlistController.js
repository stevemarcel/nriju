import asyncHandler from "express-async-handler";
import Category from "../models/Category.js";
import Product from "../models/Product.js";
import Wishlist from "../models/Wishlist.js";
import { PUBLIC_PRODUCT_FIELDS, publicProductSummary } from "../utils/format.js";

// @DESCRIPTION Get current user's wishlist
// @ROUTE       GET /api/v1/wishlist
// @ACCESS      Authenticated (verified account)
const getWishlist = asyncHandler(async (req, res) => {
  const wishlist = await Wishlist.findOne({ user: req.user._id }).populate({
    path: "products",
    select: PUBLIC_PRODUCT_FIELDS,
    match: { isActive: true },
  });
  const active = new Set((await Category.find({ isActive: true }).distinct("_id")).map(String));
  res.json({
    success: true,
    data: (wishlist?.products || [])
      .filter((p) => p && active.has(String(p.category)))
      .map(publicProductSummary),
  });
});

// @DESCRIPTION Add a product to the wishlist
// @ROUTE       POST /api/v1/wishlist/items
// @ACCESS      Authenticated (verified account)
const addToWishlist = asyncHandler(async (req, res) => {
  const { productId } = req.body;

  const product = await Product.findById(productId);
  if (
    !product ||
    !product.isActive ||
    !(await Category.exists({ _id: product.category, isActive: true }))
  ) {
    res.status(404);
    throw new Error("Product not found");
  }

  const filter = { user: req.user._id };
  const update = { $addToSet: { products: product._id } };
  try {
    await Wishlist.updateOne(filter, update, { upsert: true });
  } catch (error) {
    if (error.code !== 11000) throw error;
    await Wishlist.updateOne(filter, update);
  }

  res.json({ success: true, message: "Added to wishlist" });
});

// @DESCRIPTION Remove a product from the wishlist
// @ROUTE       DELETE /api/v1/wishlist/items/:productId
// @ACCESS      Authenticated (verified account)
const removeWishlistItem = asyncHandler(async (req, res) => {
  const { productId } = req.params;

  const result = await Wishlist.updateOne(
    { user: req.user._id },
    { $pull: { products: productId } },
  );
  if (!result.matchedCount) {
    res.status(404);
    throw new Error("Wishlist not found");
  }

  res.json({ success: true, message: "Removed from wishlist" });
});

// @DESCRIPTION Clear the entire wishlist
// @ROUTE       DELETE /api/v1/wishlist
// @ACCESS      Authenticated (verified account)
const clearWishlist = asyncHandler(async (req, res) => {
  await Wishlist.updateOne({ user: req.user._id }, { $set: { products: [] } });
  res.json({ success: true, message: "Wishlist cleared" });
});

export { getWishlist, addToWishlist, removeWishlistItem, clearWishlist };
