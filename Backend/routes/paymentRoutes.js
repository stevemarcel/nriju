import { Router } from "express";
import {
  initializePayment,
  verifyPayment,
  handleWebhook,
  checkOrderPayment,
  listPayments,
  adminVerify,
  adminRefund,
} from "../controllers/paymentController.js";
import { auth, admin, superAdmin } from "../middleware/auth.js";

// Payment initialization, verification and administration routes.
const router = Router();

router.post("/initialize", auth, initializePayment);
router.post("/verify/:reference", auth, verifyPayment);
router.post("/orders/:id/check", auth, checkOrderPayment);
router.get("/admin", auth, admin, listPayments);
router.post("/admin/:id/verify", auth, admin, adminVerify);
router.post("/admin/:id/refund", auth, superAdmin, adminRefund);
router.post("/webhook", handleWebhook);

export default router;
