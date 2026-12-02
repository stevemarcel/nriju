import { Router } from "express";
import {
  subscribe,
  unsubscribe,
  getSubscribers,
  deleteSubscriber,
  exportSubscribers,
} from "../controllers/newsletterController.js";
import { auth, admin } from "../middleware/auth.js";

// Newsletter subscription and administration routes.
const router = Router();

// Public subscription endpoint
router.post("/", subscribe);
router.post("/unsubscribe", unsubscribe);

// Admin-only management routes - auth middleware must be applied upstream
router.use(auth);
router.use(admin);
router.get("/", getSubscribers);
router.delete("/:id", deleteSubscriber);
router.get("/export", exportSubscribers);

export default router;
