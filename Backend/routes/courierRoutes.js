import { Router } from "express";
import {
  confirmCollection,
  confirmPrepaidHandoff,
  listCourierOrders,
  reissueHandoffCode,
  startDelivery,
} from "../controllers/courierController.js";
import { auth, courier } from "../middleware/auth.js";

// Assigned courier operations routes.
const router = Router();
router.use(auth, courier);
router.get("/orders", listCourierOrders);
router.post("/orders/:id/start", startDelivery);
router.post("/orders/:id/handoff-code/reissue", reissueHandoffCode);
router.post("/orders/:id/collect", confirmCollection);
router.post("/orders/:id/handoff", confirmPrepaidHandoff);

export default router;
