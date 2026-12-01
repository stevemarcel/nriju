import { Router } from "express";
import {
  initializePayment,
  verifyPayment,
  handleWebhook,
  checkOrderPayment,
  listPayments,
  adminVerify,
} from "../controllers/paymentController.js";
import { auth, admin } from "../middleware/auth.js";

const router = Router();

router.post("/initialize", auth, initializePayment);
router.post("/verify/:reference", auth, verifyPayment);
router.post("/orders/:id/check", auth, checkOrderPayment);
router.get("/admin", auth, admin, listPayments);
router.post("/admin/:id/verify", auth, admin, adminVerify);
router.post("/webhook", handleWebhook);

export default router;
