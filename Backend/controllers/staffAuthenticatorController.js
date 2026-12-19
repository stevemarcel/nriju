import { normalizeClientOrigin } from "../utils/trustedOrigins.js";
import { qrMatrix } from "../utils/staffQr.js";
import asyncHandler from "express-async-handler";
import { createHash, randomBytes, createPublicKey } from "node:crypto";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import Challenge from "../models/StaffVerification.js";
import { fail, identityFilter, hashToken, validToken } from "../utils/authSecurity.js";
import { matchingTotpStep } from "../utils/accountRecoveryPolicy.js";
import {
  base32,
  newSeed,
  encryptSeed,
  decryptSeed,
  newRecoveryCodes,
  recoveryHash,
  freshGoogleAuth,
} from "../utils/staffAuthenticatorCrypto.js";
import {
  staffContext,
  boundFilter,
  currentStaff,
  checkPassword,
  consumeFactor,
  consumeLegacy,
  legacySeed,
  consumeStaffGrant,
  audit,
  notice,
} from "../services/staffAuthenticatorService.js";
import { transaction, quota } from "../services/accountRecoveryService.js";
// * Supported staff verification purposes.
const PURPOSES = [
  "enroll",
  "replace",
  "codes",
  "payment:refund",
  "recovery:recommend",
  "recovery:approve",
  "recovery:reject",
];
// ? Return the standard staff verification response.
const json = (res, data) => res.json({ success: true, data });
// ? Project challenge status without secret material.
const view = (step) => ({
  id: String(step._id),
  primaryVerified: Boolean(step.primaryAt),
  factorVerified: Boolean(step.factorAt),
  expiresAt: step.expiresAt,
});
// ! Existing Google accounts may already have set a local password.
// ? List primary verification methods for the staff account.
const methods = (user) => ({
  password: user.passwordConfigured !== false,
  legacyPassword: user.passwordConfigured === undefined && Boolean(user.googleId),
  google: Boolean(user.googleId),
});
// ? Create a session-bound challenge with a limited lifetime.
const challenge = (ctx, kind, fields, session = null) =>
  Challenge.create(
    [
      {
        user: ctx.user._id,
        kind,
        sid: ctx.sid,
        version: ctx.user.sessionVersion ?? 0,
        expiresAt: new Date(Date.now() + 10 * 60_000),
        ...fields,
      },
    ],
    { session },
  ).then((rows) => rows[0]);
// ? Require a recent primary verification timestamp.
const primaryFilter = () => ({ $gte: new Date(Date.now() - 5 * 60_000), $lte: new Date() });
// ? Validate the role, resource and verification purpose.
const allowed = (user, purpose, resource) => {
  if (!PURPOSES.includes(purpose)) fail(400, "Invalid verification purpose.");
  if (purpose.startsWith("recovery:")) {
    if (!/^[a-f0-9]{24}$/i.test(resource || "")) fail(400, "Invalid recovery request.");
    if (
      (purpose === "recovery:recommend" && user.role !== "admin") ||
      (purpose === "recovery:approve" && user.role !== "superAdmin")
    )
      fail(403, "This operation is not available to your role.");
  } else if (purpose === "payment:refund") {
    if (user.role !== "superAdmin") fail(403, "Only the Super Admin can authorize refunds.");
    if (typeof resource !== "string" || !/^[a-f0-9]{24}$/i.test(resource))
      fail(400, "Invalid payment resource.");
  } else if (resource !== "account") fail(400, "Invalid verification resource.");
  if ((purpose === "enroll") === Boolean(user.staffAuthenticatorReady))
    fail(409, "Authenticator status changed. Refresh and try again.");
};
// @DESCRIPTION Get staff authenticator enrollment and verification methods
// @ROUTE       GET /api/v1/staff-authenticator/status
// @ACCESS      Admin or Super Admin (authenticated; enrollment not required)
const status = asyncHandler(async (req, res) => {
  const user = await currentStaff(staffContext(req));
  json(res, {
    ready: Boolean(user.staffAuthenticatorReady),
    legacy: Boolean(legacySeed(user)),
    methods: methods(user),
    recoveryRemaining: user.staffAuthenticator?.recoveryHashes?.length ?? 0,
  });
});
// @DESCRIPTION Start a purpose-bound staff verification challenge
// @ROUTE       POST /api/v1/staff-authenticator/step
// @ACCESS      Admin or Super Admin (authenticated; enrollment not required)
const start = asyncHandler(async (req, res) => {
  const ctx = staffContext(req),
    user = await currentStaff(ctx);
  const { purpose, resource } = req.body;
  allowed(user, purpose, resource);
  await quota("staff-verification-start", user._id, 30);
  const step = await challenge(ctx, "step", { purpose, resource });
  json(res, {
    ...view(step),
    methods: methods(user),
    googleOrigin: normalizeClientOrigin(process.env.CLIENT_URL),
    factorRequired: purpose !== "enroll" || Boolean(legacySeed(user)),
    allowRecovery: purpose === "replace",
  });
});
// @DESCRIPTION Get the status of a session-bound verification challenge
// @ROUTE       GET /api/v1/staff-authenticator/step/:id
// @ACCESS      Admin or Super Admin (authenticated; enrollment not required)
const stepStatus = asyncHandler(async (req, res) => {
  const step = await Challenge.findOne(boundFilter(staffContext(req), "step", req.params.id));
  if (!step) fail(404, "Verification expired. Start again.");
  json(res, view(step));
});
// ? Record primary verification and update factor requirements.
const markPrimary = async (ctx, step, time, user) => {
  const noFactor = step.purpose === "enroll" && !legacySeed(user);
  return Challenge.findOneAndUpdate(
    boundFilter(ctx, "step", step._id),
    {
      $set: {
        primaryAt: time,
        ...(noFactor ? { factorAt: new Date(), factorMethod: "none" } : {}),
      },
      ...(!noFactor ? { $unset: { factorAt: 1, factorMethod: 1 } } : {}),
    },
    { returnDocument: "after" },
  );
};
// @DESCRIPTION Verify the primary password for a staff challenge
// @ROUTE       POST /api/v1/staff-authenticator/step/:id/password
// @ACCESS      Admin or Super Admin (authenticated; enrollment not required)
const password = asyncHandler(async (req, res) => {
  const ctx = staffContext(req);
  await quota("staff-primary", ctx.user._id, 5);
  const step = await Challenge.findOne(boundFilter(ctx, "step", req.params.id));
  if (!step) fail(400, "Verification expired. Start again.");
  const user = await currentStaff(ctx);
  allowed(user, step.purpose, step.resource);
  await checkPassword(ctx, req.body.password);
  const updated = await markPrimary(ctx, step, new Date(), user);
  if (!updated) fail(400, "Verification expired.");
  json(res, view(updated));
});
// @DESCRIPTION Verify and consume an allowed authenticator factor
// @ROUTE       POST /api/v1/staff-authenticator/step/:id/factor
// @ACCESS      Admin or Super Admin (authenticated; enrollment not required)
const factor = asyncHandler(async (req, res) => {
  const ctx = staffContext(req);
  await quota("staff-factor", ctx.user._id, 5);
  const updated = await transaction(async (session) => {
    const filter = {
      ...boundFilter(ctx, "step", req.params.id),
      primaryAt: primaryFilter(),
      factorAt: null,
    };
    const step = await Challenge.findOne(filter).session(session);
    if (!step) fail(400, "Verify your identity again.");
    const user = await currentStaff(ctx, session);
    allowed(user, step.purpose, step.resource);
    let method;
    if (step.purpose === "enroll") {
      if (!legacySeed(user)) fail(409, "Restart verification.");
      await consumeLegacy(user, req.body.code, session);
      method = "legacy";
    } else
      method = await consumeFactor(user, req.body.code, {
        allowRecovery: step.purpose === "replace",
        session,
      });
    const result = await Challenge.findOneAndUpdate(
      filter,
      { $set: { factorAt: new Date(), factorMethod: method } },
      { returnDocument: "after", session },
    );
    if (!result) fail(409, "Verification changed.");
    return result;
  });
  json(res, view(updated));
});
// ? Build the Google staff verification callback URL.
const callback = () =>
  `${process.env.CLIENT_URL.replace(/\/$/, "")}/api/v1/staff-authenticator/google/callback`;
// ? Render the verification result for the popup window.
const popup = (res, success) =>
  res
    .status(success ? 200 : 400)
    .type("html")
    .send(
      `<!doctype html><html lang="en"><meta charset="utf-8"><title>Nriju staff verification</title><body><h1>${success ? "Google identity verified" : "Google verification unsuccessful"}</h1><p>${success ? "Return to Nriju and continue verification." : "Sign into your linked Google account again, then retry. Google must supply a recent authentication time. Alternatively, use your configured Nriju password."}</p><p>You may close this window.</p></body></html>`,
    );
// ? Fetch Google JSON with a bounded request timeout.
const fetchJson = async (url, options) => {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(12_000) });
  if (!response.ok) throw new Error("Google request failed");
  return response.json();
};
// @DESCRIPTION Start linked Google verification for a staff challenge
// @ROUTE       GET /api/v1/staff-authenticator/google
// @ACCESS      Admin or Super Admin (authenticated; enrollment not required)
const google = asyncHandler(async (req, res) => {
  const ctx = staffContext(req),
    user = await currentStaff(ctx);
  await quota("staff-google", user._id, 10);
  if (!user.googleId || !process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET)
    fail(403, "Linked Google verification unavailable.");
  const filter = boundFilter(ctx, "step", req.query.id),
    step = await Challenge.findOne(filter);
  if (!step) fail(400, "Verification expired.");
  allowed(user, step.purpose, step.resource);
  const state = randomBytes(32).toString("hex"),
    verifier = randomBytes(32).toString("base64url"),
    nonce = randomBytes(32).toString("hex");
  await Challenge.updateOne(filter, {
    $set: { oauthStateHash: hashToken(state), oauthVerifier: verifier, oauthNonce: nonce },
    $unset: { primaryAt: 1, factorAt: 1, factorMethod: 1 },
  });
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: callback(),
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    prompt: "select_account",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    claims: JSON.stringify({ id_token: { auth_time: { essential: true } } }),
  });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
});
// @DESCRIPTION Validate Google identity and complete the primary verification step
// @ROUTE       GET /api/v1/staff-authenticator/google/callback
// @ACCESS      Admin or Super Admin (authenticated; enrollment not required)
const googleCallback = asyncHandler(async (req, res) => {
  try {
    const ctx = staffContext(req);
    if (
      !validToken(req.query.state) ||
      typeof req.query.code !== "string" ||
      req.query.code.length > 4096
    )
      return popup(res, false);
    const step = await Challenge.findOneAndUpdate(
      {
        kind: "step",
        user: ctx.user._id,
        sid: ctx.sid,
        version: ctx.user.sessionVersion ?? 0,
        oauthStateHash: hashToken(req.query.state),
        expiresAt: { $gt: new Date() },
      },
      { $unset: { oauthStateHash: 1, oauthVerifier: 1, oauthNonce: 1 } },
    );
    if (!step) return popup(res, false);
    const response = await fetchJson("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: req.query.code,
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        redirect_uri: callback(),
        grant_type: "authorization_code",
        code_verifier: step.oauthVerifier,
      }),
    });
    const header = jwt.decode(response.id_token, { complete: true })?.header;
    if (header?.alg !== "RS256" || !header.kid) return popup(res, false);
    const jwks = await fetchJson("https://www.googleapis.com/oauth2/v3/certs");
    const key = jwks.keys?.find((k) => k.kid === header.kid && k.kty === "RSA");
    if (!key) return popup(res, false);
    const claims = jwt.verify(response.id_token, createPublicKey({ key, format: "jwk" }), {
      algorithms: ["RS256"],
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: process.env.GOOGLE_CLIENT_ID,
      clockTolerance: 30,
    });
    const user = await currentStaff(ctx);
    allowed(user, step.purpose, step.resource);
    if (
      !user.googleId ||
      claims.sub !== user.googleId ||
      claims.nonce !== step.oauthNonce ||
      claims.email_verified !== true ||
      (claims.azp && claims.azp !== process.env.GOOGLE_CLIENT_ID) ||
      !Number.isInteger(claims.exp) ||
      !freshGoogleAuth(claims.auth_time)
    )
      return popup(res, false);
    const updated = await markPrimary(
      ctx,
      step,
      new Date(Math.min(Date.now(), claims.auth_time * 1000)),
      user,
    );
    return popup(res, Boolean(updated));
  } catch {
    return popup(res, false);
  }
});
// @DESCRIPTION Begin authenticator enrollment or replacement
// @ROUTE       POST /api/v1/staff-authenticator/enrollment
// @ACCESS      Admin or Super Admin (authenticated; enrollment not required)
const beginEnrollment = asyncHandler(async (req, res) => {
  const ctx = staffContext(req);
  await quota("staff-enroll", ctx.user._id, 5);
  const seed = newSeed();
  const record = await transaction(async (session) => {
    const user = await currentStaff(ctx, session);
    const purpose = user.staffAuthenticatorReady ? "replace" : "enroll";
    await consumeStaffGrant(ctx, req.body.grant, purpose, "account", session);
    await Challenge.deleteMany({ user: user._id, kind: "enroll" }, { session });
    return challenge(
      ctx,
      "enroll",
      { purpose, resource: "account", encryptedSecret: encryptSeed(seed, user._id) },
      session,
    );
  });
  const key = base32(seed),
    uri = `otpauth://totp/${encodeURIComponent(`Nriju Staff:${ctx.user.email}`)}?secret=${key}&issuer=Nriju%20Staff&algorithm=SHA1&digits=6&period=30`;
  json(res, { id: String(record._id), key, matrix: qrMatrix(uri), expiresAt: record.expiresAt });
});
// @DESCRIPTION Confirm enrollment and issue recovery codes
// @ROUTE       POST /api/v1/staff-authenticator/enrollment/confirm
// @ACCESS      Admin or Super Admin (authenticated; enrollment not required)
const finishEnrollment = asyncHandler(async (req, res) => {
  const ctx = staffContext(req);
  await quota("staff-enroll-confirm", ctx.user._id, 8);
  const codes = newRecoveryCodes();
  await transaction(async (session) => {
    const user = await currentStaff(ctx, session);
    const record = await Challenge.findOneAndDelete(boundFilter(ctx, "enroll", req.body.id), {
      session,
    });
    if (!record || (record.purpose === "replace") !== Boolean(user.staffAuthenticatorReady))
      fail(400, "Setup expired. Start again.");
    const step = matchingTotpStep(decryptSeed(record.encryptedSecret, user._id), req.body.code);
    if (step === null) fail(400, "Incorrect code. Use your new authenticator entry.");
    const updated = await User.updateOne(
      {
        ...identityFilter(user),
        role: user.role,
        staffAuthenticatorReady: user.staffAuthenticatorReady ? true : { $ne: true },
      },
      {
        $set: {
          staffAuthenticatorReady: true,
          staffAuthenticatorLegacyBlocked: true,
          staffAuthenticator: {
            encryptedSecret: record.encryptedSecret,
            lastStep: step,
            recoveryHashes: codes.map((c) => recoveryHash(c, user._id)),
          },
        },
      },
      { session },
    );
    if (updated.modifiedCount !== 1) fail(409, "Account changed. Start again.");
    await Challenge.deleteMany({ user: user._id }, { session });
    await audit(
      user,
      record.purpose === "replace" ? "authenticator_replaced" : "authenticator_enrolled",
      session,
    );
    await notice(
      user,
      record.purpose === "replace"
        ? "Your staff authenticator was replaced"
        : "Your staff authenticator was enrolled",
      session,
    );
  });
  json(res, { codes });
});
// @DESCRIPTION Regenerate authenticator recovery codes
// @ROUTE       POST /api/v1/staff-authenticator/codes
// @ACCESS      Admin or Super Admin (authenticated; enrollment not required)
const regenerate = asyncHandler(async (req, res) => {
  const ctx = staffContext(req),
    codes = newRecoveryCodes();
  await transaction(async (session) => {
    const user = await consumeStaffGrant(ctx, req.body.grant, "codes", "account", session);
    const result = await User.updateOne(
      { ...identityFilter(user), role: user.role, staffAuthenticatorReady: true },
      {
        $set: { "staffAuthenticator.recoveryHashes": codes.map((c) => recoveryHash(c, user._id)) },
      },
      { session },
    );
    if (result.modifiedCount !== 1) fail(409, "Authenticator changed.");
    await audit(user, "recovery_codes_regenerated", session);
    await notice(user, "Your staff emergency codes were regenerated", session);
  });
  json(res, { codes });
});

export {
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
};
