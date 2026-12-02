import { Router } from "express";
import { auth, requireStaffEnrollment } from "../middleware/auth.js";
import {
  listLocations,
  listOrders,
  reissuePickupCode,
  confirmPickup,
} from "../controllers/pickupController.js";
// Scoped pickup operations routes.
const router = Router();
// ! Verify account access before applying location scope in the controllers.
router.use(auth, (req, res, next) =>
  ["pickupStaff", "admin", "superAdmin"].includes(req.user.role)
    ? next()
    : res.status(403).json({ success: false, message: "Pickup access denied." }),
);
router.use(requireStaffEnrollment);
router.get("/locations", listLocations);
router.get("/orders", listOrders);
router.post("/orders/:id/handoff-code/reissue", reissuePickupCode);
router.post("/orders/:id/confirm", confirmPickup);
export default router;
