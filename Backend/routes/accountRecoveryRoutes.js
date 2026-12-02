import { requireTrustedOriginExceptGoogleCallback } from "../utils/trustedOrigins.js";
import { Router } from "express";
import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import rateLimit from "express-rate-limit";
import { auth, admin } from "../middleware/auth.js";
import {
  submitRecovery,
  recoveryStatus,
  verifyRecoveryEmail,
  provePassword,
  prepareGoogleProof,
  requireGoogleProofSession,
  finishGoogleProof,
  customerMessage,
  cancelRecovery,
  disputeRecovery,
  listRecoveries,
  recoveryDetail,
  staffAction,
} from "../controllers/accountRecoveryController.js";

// Account recovery routes.
const router = Router();
// ? Create a rate limiter for each recovery operation class.
const limit = (max) =>
  rateLimit({
    windowMs: 15 * 60_000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: "Too many recovery requests. Try again later." },
  });
// * Recovery limits for submission, public requests, proof and staff actions.
const submissionLimit = limit(5),
  publicLimit = limit(60),
  proofLimit = limit(10),
  staffLimit = limit(30);
// ! Do not cache recovery responses or expose their URLs as referrers.
router.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  res.set("Referrer-Policy", "no-referrer");
  next();
});
router.use(requireTrustedOriginExceptGoogleCallback);
router.post("/", submissionLimit, submitRecovery);
router.post("/status", publicLimit, recoveryStatus);
router.post("/verify", publicLimit, verifyRecoveryEmail);
router.post("/proof/password", proofLimit, provePassword);
router.post("/message", publicLimit, customerMessage);
router.post("/cancel", publicLimit, cancelRecovery);
router.post("/dispute", publicLimit, disputeRecovery);
router.post("/google/prepare", proofLimit, prepareGoogleProof);
// Separate strategy: never signs in, creates users, or links accounts.
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  passport.use(
    "recovery-google",
    new GoogleStrategy(
      {
        state: true,
        sessionKey: "oauth2:recovery-google",
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL: `${process.env.CLIENT_URL.replace(/\/$/, "")}/api/v1/recovery/google/callback`,
      },
      (_access, _refresh, profile, done) => {
        const claims = profile._json || {};
        if (!profile.id || !(claims.email_verified === true || claims.verified_email === true))
          return done(null, false);
        done(null, { recoveryGoogleId: profile.id });
      },
    ),
  );
  router.get(
    "/google",
    proofLimit,
    requireGoogleProofSession,
    passport.authenticate("recovery-google", {
      scope: ["profile", "email"],
      prompt: "select_account",
      session: false,
    }),
  );
  router.get("/google/callback", proofLimit, requireGoogleProofSession, (req, res, next) => {
    passport.authenticate("recovery-google", { session: false }, (error, identity) => {
      // Never call req.login. Only the separate proof handler may consume the result.
      req.user = !error && identity ? identity : null;
      finishGoogleProof(req, res, next);
    })(req, res, next);
  });
} else {
  router.get("/google", (_req, res) =>
    res.redirect(`${process.env.CLIENT_URL}/account-recovery/status?google=failed`),
  );
}
router.get("/admin", auth, admin, listRecoveries);
router.get("/admin/:id", auth, admin, recoveryDetail);
router.post("/admin/:id/action", auth, admin, staffLimit, staffAction);
// Recovery routes never expose database internals, token hashes or development stacks.
router.use((error, _req, res, next) => {
  if (res.headersSent) return next(error);
  const status = Number(
    error.status || error.statusCode || (res.statusCode >= 400 ? res.statusCode : 500),
  );
  if (error.code === 11000 || error.name === "VersionError")
    return res
      .status(409)
      .json({ success: false, message: "Recovery request changed. Refresh and try again." });
  if (Number.isInteger(status) && status >= 400 && status < 500 && error.name === "Error")
    return res.status(status).json({ success: false, message: error.message });
  if (status === 503)
    return res.status(503).json({
      success: false,
      message: "Account recovery is temporarily unavailable. Contact support.",
    });
  console.error("Account recovery request failed:", error.name);
  return res
    .status(500)
    .json({ success: false, message: "Something went wrong. Please try again." });
});
export default router;
