import { requireTrustedOriginExceptGoogleCallback } from "../utils/trustedOrigins.js";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { auth } from "../middleware/auth.js";
import {
  status,
  start,
  stepStatus,
  password,
  factor,
  google,
  googleCallback,
  beginEnrollment,
  finishEnrollment,
  regenerate,
} from "../controllers/staffAuthenticatorController.js";
// Staff verification and authenticator management routes.
const router = Router();
// ! Prevent caching and referrer disclosure on staff verification routes.
router.use((_req, res, next) => {
  res.set({
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  });
  next();
});
router.use(requireTrustedOriginExceptGoogleCallback);
router.use(auth, (req, res, next) =>
  ["admin", "superAdmin"].includes(req.user.role)
    ? next()
    : res.status(403).json({ success: false, message: "Staff access required." }),
);
router.use(
  rateLimit({ windowMs: 15 * 60_000, max: 100, standardHeaders: true, legacyHeaders: false }),
);
router.get("/status", status);
router.post("/step", start);
router.get("/step/:id", stepStatus);
router.post("/step/:id/password", password);
router.post("/step/:id/factor", factor);
router.get("/google", google);
router.get("/google/callback", googleCallback);
router.post("/enrollment", beginEnrollment);
router.post("/enrollment/confirm", finishEnrollment);
router.post("/codes", regenerate);
// ! Keep internal verification failures out of the client response.
router.use((error, _req, res, next) => {
  if (res.headersSent) return next(error);
  const code = Number(
    error.status || error.statusCode || (res.statusCode >= 400 ? res.statusCode : 500),
  );
  if (error.code === 11000 || error.name === "VersionError")
    return res
      .status(409)
      .json({ success: false, message: "Security state changed. Start again." });
  if (code >= 400 && code < 500 && error.name === "Error")
    return res.status(code).json({ success: false, message: error.message });
  console.error("Staff authenticator operation failed:", error.name);
  return res
    .status(500)
    .json({ success: false, message: "Staff security operation could not be completed." });
});
export default router;
