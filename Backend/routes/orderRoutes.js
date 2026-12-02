import {
  getPaymentReceipt,
  getRefundConfirmation,
} from "../controllers/paymentReceiptController.js";
import { Router } from "express";
import {
  createOrder,
  getCheckoutAttempt,
  closeCheckout,
  getMyOrders,
  getOrderById,
  updateOrderStatus,
  getAllOrders,
} from "../controllers/orderController.js";
import { auth, admin } from "../middleware/auth.js";
import {
  assignCourier,
  getHandoffCode,
  reconcileCollection,
} from "../controllers/courierController.js";

import { confirmPickup } from "../controllers/pickupController.js";

// Checkout, order history and fulfilment routes.
const router = Router();

router.post("/", auth, createOrder);
router.get("/", auth, getMyOrders);

// Static routes before /:id.
router.get("/all", auth, admin, getAllOrders);
router.get("/checkout-attempt", auth, getCheckoutAttempt);
router.post("/checkout-attempt/close", auth, closeCheckout);

// Financial documents and handoff codes are owner-only; order details also allow administrators.
router.get("/:id/receipt", auth, getPaymentReceipt);
router.get("/:id/refunds/:reference/confirmation", auth, getRefundConfirmation);
router.get("/:id", auth, getOrderById);
router.get("/:id/handoff-code", auth, getHandoffCode);
router.patch("/:id/status", auth, admin, updateOrderStatus);
router.patch("/:id/assign-courier", auth, admin, assignCourier);
router.patch("/:id/reconcile", auth, admin, reconcileCollection);
router.post("/:id/confirm-pickup", auth, admin, confirmPickup);

export default router;
