import ActivityLog from "../models/ActivityLog.js";
import { staffActivity } from "../utils/securityActivity.js";
import mongoose from "mongoose";
import { renderEmail } from "./emailTemplates.js";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import User from "../models/User.js";
import Challenge from "../models/StaffVerification.js";
import Audit from "../models/StaffAuthenticatorAudit.js";
import Limit from "../models/AccountRecoveryLimit.js";
import EmailOutbox from "../models/EmailOutbox.js";
import { fail, identityFilter } from "../utils/authSecurity.js";
import { matchingTotpStep } from "../utils/accountRecoveryPolicy.js";
import {
  STAFF_ROLES,
  decryptSeed,
  recoveryHash,
  validRecoveryCode,
} from "../utils/staffAuthenticatorCrypto.js";
export const staffContext = (req) => {
  if (
    !req.user ||
    !STAFF_ROLES.includes(req.user.role) ||
    !req.user.isVerified ||
    !req.authSessionId
  )
    fail(403, "Verified staff account required.");
  return { user: req.user, sid: req.authSessionId };
};
export const boundFilter = (ctx, kind, id) => {
  if (!mongoose.isValidObjectId(id)) fail(400, "Invalid or expired verification.");
  return {
    _id: id,
    user: ctx.user._id,
    kind,
    sid: ctx.sid,
    version: ctx.user.sessionVersion ?? 0,
    expiresAt: { $gt: new Date() },
  };
};
export const currentStaff = async (ctx, session = null) => {
  const user = await User.findOne({
    ...identityFilter(ctx.user),
    role: ctx.user.role,
    isVerified: true,
  })
    .select("+staffAuthenticator +staffAuthenticatorLegacyBlocked +passwordConfigured")
    .session(session);
  if (!user || !STAFF_ROLES.includes(user.role))
    fail(403, "Staff identity changed. Sign in again.");
  return user;
};
export const checkPassword = async (ctx, password) => {
  const user = await User.findOne({ ...identityFilter(ctx.user), role: ctx.user.role }).select(
    "+password +passwordConfigured",
  );
  if (
    !user ||
    user.passwordConfigured === false ||
    typeof password !== "string" ||
    !password ||
    Buffer.byteLength(password, "utf8") > 72 ||
    !(await bcrypt.compare(password, user.password))
  )
    fail(400, "Identity verification failed.");
};
export const audit = async (user, event, session, fields = {}) => {
  await Audit.create([{ user: user._id, event, ...fields }], { session });
  const entry = staffActivity(user, event);
  if (entry) await ActivityLog.create([entry], { session });
};
export const notice = (user, message, session) =>
  EmailOutbox.create(
    [
      {
        eventKey: `email:security:staff-authenticator:${randomUUID()}`,
        user: user._id,
        to: user.email,
        ...renderEmail({
          subject: "Nriju staff security update",
          eyebrow: "Nriju staff security",
          name: user.name,
          paragraphs: [message],
          notice: "Contact Nriju support immediately if this change was unexpected.",
        }),
      },
    ],
    { session },
  );
export const legacySeed = (user) => {
  if (user.staffAuthenticatorLegacyBlocked || user.staffAuthenticatorReady) return null;
  let map;
  try {
    map = JSON.parse(process.env.ACCOUNT_RECOVERY_STAFF_TOTP_SECRETS || "{}");
  } catch {
    fail(503, "Legacy authenticator configuration is invalid.");
  }
  if (
    !map ||
    typeof map !== "object" ||
    Array.isArray(map) ||
    Object.values(map).some((v) => typeof v !== "string" || !/^[a-f0-9]{40}$/i.test(v)) ||
    new Set(Object.values(map).map((v) => v.toLowerCase())).size !== Object.keys(map).length
  )
    fail(503, "Legacy authenticator configuration is invalid.");
  return Object.hasOwn(map, String(user._id)) ? map[String(user._id)] : null;
};
export const consumeLegacy = async (user, code, session) => {
  const seed = legacySeed(user);
  if (!seed) return;
  const step = matchingTotpStep(seed, code);
  if (step === null) fail(400, "Enter a current code from your existing staff authenticator.");
  try {
    await Limit.create(
      [
        {
          _id: `staff-totp:${user._id}:${step}`,
          count: 1,
          expiresAt: new Date((step + 4) * 30_000),
        },
      ],
      { session },
    );
  } catch (err) {
    if (err.code === 11000) fail(400, "Code already used. Wait for a new code.");
    throw err;
  }
};
export const consumeFactor = async (user, code, { allowRecovery = false, session } = {}) => {
  if (!user.staffAuthenticatorReady || !user.staffAuthenticator?.encryptedSecret)
    fail(403, "Authenticator setup required.");
  const credential = user.staffAuthenticator;
  const filter = {
    ...identityFilter(user),
    role: user.role,
    staffAuthenticatorReady: true,
    "staffAuthenticator.encryptedSecret": credential.encryptedSecret,
  };
  const step = matchingTotpStep(decryptSeed(credential.encryptedSecret, user._id), code);
  if (step !== null) {
    const changed = await User.updateOne(
      { ...filter, "staffAuthenticator.lastStep": { $lt: step } },
      { $set: { "staffAuthenticator.lastStep": step } },
      { session },
    );
    if (changed.modifiedCount !== 1) fail(400, "Code already used. Wait for a new code.");
    return "totp";
  }
  if (allowRecovery && validRecoveryCode(code)) {
    const hash = recoveryHash(code, user._id);
    const changed = await User.updateOne(
      { ...filter, "staffAuthenticator.recoveryHashes": hash },
      { $pull: { "staffAuthenticator.recoveryHashes": hash } },
      { session },
    );
    if (changed.modifiedCount === 1) {
      await audit(user, "emergency_code_used", session);
      await notice(user, "An emergency authenticator recovery code was used", session);
      return "recovery";
    }
  }
  fail(400, "Invalid or expired authenticator code.");
};
export const consumeStaffGrant = async (ctx, id, purpose, resource, session) => {
  const now = new Date(),
    earliest = new Date(Date.now() - 5 * 60_000);
  const user = await currentStaff(ctx, session);
  const filter = {
    ...boundFilter(ctx, "step", id),
    purpose,
    resource,
    primaryAt: { $gte: earliest, $lte: now },
    factorAt: { $gte: earliest, $lte: now },
  };
  const record = await Challenge.findOneAndDelete(filter, { session });
  if (
    !record ||
    (purpose.startsWith("recovery:") &&
      (!user.staffAuthenticatorReady || record.factorMethod !== "totp"))
  )
    fail(403, "Verification expired or was already used. Verify again.");
  const expected =
    purpose === "enroll"
      ? legacySeed(user)
        ? ["legacy"]
        : ["none"]
      : purpose === "replace"
        ? ["totp", "recovery"]
        : ["totp"];
  if (
    !expected.includes(record.factorMethod) ||
    (purpose === "enroll") === Boolean(user.staffAuthenticatorReady)
  )
    fail(403, "Authenticator status changed. Verify again.");
  // Write the current staff record in the same transaction to conflict with demotion/replacement.
  const locked = await User.updateOne(
    {
      ...identityFilter(user),
      role: user.role,
      staffAuthenticatorReady: user.staffAuthenticatorReady ? true : { $ne: true },
    },
    { $inc: { staffVerificationSerial: 1 } },
    { session },
  );
  if (locked.modifiedCount !== 1) fail(409, "Staff status changed. Verify again.");
  await audit(user, "verification_consumed", session, {
    purpose,
    resource,
    method: record.factorMethod,
  });
  return user;
};
