import { requireTrustedOrigin } from "../utils/trustedOrigins.js";
import { Router } from "express";
import passport from "passport";
import rateLimit from "express-rate-limit";
import {
  register,
  login,
  logout,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPassword,
  changePassword,
  googleCallback,
  getMe,
  updateMe,
  addAddress,
  deleteAvatar,
  getAvatarSource,
  deleteAddress,
  updateAddress,
  setAddressDefault,
} from "../controllers/authController.js";
import { auth, authUnverified } from "../middleware/auth.js";
import { authLimiter } from "../middleware/rateLimit.js";
import { uploadAvatar } from "../middleware/upload.js";

import {
  getEmailChange,
  requestEmailChange,
  cancelEmailChange,
  confirmEmailChange,
  getEmailChangeDetails,
} from "../controllers/emailChangeController.js";

// Account authentication and security routes.
const router = Router();
// ! Limit repeated security-link and verification requests independently of login attempts.
const securityLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many security requests. Try again later." },
});
router.post("/register", requireTrustedOrigin, authLimiter, register);
router.post("/login", requireTrustedOrigin, authLimiter, login);
router.post("/logout", requireTrustedOrigin, logout);
router.post("/verify-email", requireTrustedOrigin, authUnverified, securityLimiter, verifyEmail);
router.post(
  "/resend-verification",
  requireTrustedOrigin,
  authUnverified,
  securityLimiter,
  resendVerification,
);
router.get("/email-change", auth, getEmailChange);
router.post("/email-change", requireTrustedOrigin, auth, securityLimiter, requestEmailChange);
router.delete("/email-change", requireTrustedOrigin, auth, securityLimiter, cancelEmailChange);
router.post("/email-change/details", requireTrustedOrigin, securityLimiter, getEmailChangeDetails);
router.post("/email-change/confirm", requireTrustedOrigin, securityLimiter, confirmEmailChange);
router.post("/forgot-password", requireTrustedOrigin, authLimiter, forgotPassword);
router.post("/reset-password", requireTrustedOrigin, authLimiter, resetPassword);
router.post("/change-password", requireTrustedOrigin, auth, authLimiter, changePassword);
router.get(
  "/google",
  passport.authenticate("google", { scope: ["profile", "email"], session: false }),
);
router.get(
  "/google/callback",
  passport.authenticate("google", {
    failureRedirect: `${process.env.CLIENT_URL.replace(/\/$/, "")}/login?google=failed`,
    session: false,
  }),
  googleCallback,
);
router.get("/me", authUnverified, getMe);
router.put("/me", auth, updateMe);
router.get("/me/avatar/source", auth, getAvatarSource);
router.post("/me/avatar", auth, uploadAvatar, updateMe);
router.delete("/me/avatar", auth, deleteAvatar);
router.post("/me/addresses", auth, addAddress);
router.put("/me/addresses/:addressId", auth, updateAddress);
router.patch("/me/addresses/:addressId/default", auth, setAddressDefault);
router.delete("/me/addresses/:addressId", auth, deleteAddress);

export default router;
