import { Router } from "express";
import {
  getProducts,
  getFeatured,
  getProductBySlug,
  createProduct,
  updateProduct,
  deleteProduct,
  getAllProducts,
  getProductStats,
} from "../controllers/productController.js";
import { auth, admin } from "../middleware/auth.js";
import { uploadProductImageFiles } from "../middleware/upload.js";

// Storefront and administrative product routes.
const router = Router();

// Public storefront routes.
router.get("/", getProducts);
router.get("/featured", getFeatured);

// Static admin routes must be registered before /:slug.
router.get("/all", auth, admin, getAllProducts);
router.get("/stats", auth, admin, getProductStats);

// Public product detail. Keep this outside the admin middleware.
router.get("/:slug", getProductBySlug);

// Admin product mutations. Images travel with the form request so an upload
// cannot be permanently committed without a matching database save.
router.post("/", auth, admin, uploadProductImageFiles, createProduct);
router.put("/:id", auth, admin, uploadProductImageFiles, updateProduct);
router.delete("/:id", auth, admin, deleteProduct);

export default router;
