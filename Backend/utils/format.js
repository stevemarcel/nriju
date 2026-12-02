// Display helpers for the API response layer.
// Money is stored as integer kobo; naira only appears at render time.
import { toNaira } from "./money.js";

export const formatPrice = (kobo) =>
  `₦${toNaira(kobo).toLocaleString("en-NG", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;

// ? Build the public product projection without acquisition costs.
export const publicProductSummary = (product) => ({
  _id: product._id,
  name: product.name,
  slug: product.slug,
  description: product.description,
  price: product.price,
  compareAtPrice: product.compareAtPrice,
  unit: product.unit,
  productType: product.productType,
  prepLeadTime: product.prepLeadTime,
  maxDailyQty: product.maxDailyQty,
  stock: product.stock,
  // Preserve the populated category object rather than collapsing it to its ID.
  category: product.category,
  images: product.images,
  tags: product.tags,
  isActive: product.isActive,
  isFeatured: product.isFeatured,
  averageRating: product.averageRating,
  reviewCount: product.reviewCount,
  salesCount: product.salesCount,
  createdAt: product.createdAt,
  updatedAt: product.updatedAt,
});

export const PUBLIC_PRODUCT_FIELDS =
  "_id name slug description price compareAtPrice unit productType prepLeadTime maxDailyQty stock category images tags isActive isFeatured averageRating reviewCount salesCount createdAt updatedAt";

// ? Extend the public projection with the administrator-only acquisition cost.
export const adminProductSummary = (product) => ({
  ...publicProductSummary(product),
  costPrice: product.costPrice ?? null,
});
