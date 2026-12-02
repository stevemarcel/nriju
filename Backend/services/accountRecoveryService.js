import ActivityLog from "../models/ActivityLog.js";
import { recoveryActivity } from "../utils/securityActivity.js";
import mongoose from "mongoose";
import { renderEmail } from "./emailTemplates.js";
import bcrypt from "bcryptjs";
import Recovery from "../models/AccountRecoveryRequest.js";
import Audit from "../models/AccountRecoveryAudit.js";
import Limit from "../models/AccountRecoveryLimit.js";
import User from "../models/User.js";
import EmailOutbox from "../models/EmailOutbox.js";
import PasswordResetToken from "../models/PasswordResetToken.js";
import EmailVerificationToken from "../models/EmailVerificationToken.js";
import EmailChangeRequest from "../models/EmailChangeRequest.js";
import { fail, hashToken, identityFilter, issueSecret } from "../utils/authSecurity.js";
import {
  ACTIVE_RECOVERY_STATUSES,
  recoveryEnabled,
  canComplete,
} from "../utils/accountRecoveryPolicy.js";

export const requireRecoveryEnabled = () => {
  if (!recoveryEnabled() || !process.env.BREVO_API_KEY)
    fail(503, "Account recovery is currently unavailable. Contact support.");
};
export const unavailable = () =>
  fail(
    400,
    "This recovery link or action is unavailable. Check your latest email or contact support.",
  );
export const safeText = (value, max = 1000) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
export const escapeHtml = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
export const recoveryEmail = (to, subject, text, url, label = "Open Nriju") => ({
  to,
  ...renderEmail({
    subject,
    eyebrow: "Nriju account recovery",
    paragraphs: [text],
    ...(url ? { action: { url, label } } : {}),
  }),
});
// ? Run recovery writes in a transaction and always release the session.
export const transaction = async (work) => {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(() => work(session));
  } finally {
    await session.endSession();
  }
};
export const recordEvent = async (record, action, actor, fromStatus, session) => {
  await Audit.create(
    [
      {
        request: record._id,
        reference: record.reference,
        action,
        actor: actor || undefined,
        fromStatus,
        toStatus: record.status,
      },
    ],
    { session },
  );
  const performer = actor
    ? await User.findById(actor).select("role").session(session).lean()
    : null;
  const systemEvent = [
    "verification_delivery_failed",
    "warning_delivery_failed",
    "expired",
    "insufficient_hold_time",
    "hold_started",
    "identity_or_approval_changed",
    "new_email_unavailable",
    "completed",
  ].includes(action);
  await ActivityLog.create(
    [
      recoveryActivity(
        record,
        action,
        actor,
        performer?.role || (systemEvent ? "system" : undefined),
        fromStatus,
      ),
    ],
    { session },
  );
};
// ? Persist the recovery transition and its audit trail together.
export const transition = async (record, status, action, actor, session) => {
  const before = record.status;
  record.status = status;
  await record.save({ session });
  await recordEvent(record, action, actor, before, session);
};
export const queueEmail = (record, suffix, message, session) =>
  EmailOutbox.create(
    [
      {
        eventKey: `email:security:recovery:${record._id}:${suffix}`,
        user: record.user || null,
        ...message,
      },
    ],
    { session },
  );

// Durable fixed-window quotas survive restarts and apply across app instances.
export const quota = async (scope, value, max, windowMs = 15 * 60_000) => {
  const now = Date.now();
  const bucket = Math.floor(now / windowMs);
  const id = `${scope}:${hashToken(String(value))}:${bucket}`;
  let result;
  try {
    result = await Limit.findOneAndUpdate(
      { _id: id },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((bucket + 2) * windowMs) } },
      { upsert: true, new: true },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    result = await Limit.findOneAndUpdate({ _id: id }, { $inc: { count: 1 } }, { new: true });
  }
  if (!result || result.count > max) fail(429, "Too many recovery attempts. Try again later.");
};

export const userForRecord = (record, session) =>
  User.findOne({
    ...identityFilter({ _id: record.user }, record.oldEmail, record.sessionVersion),
    role: "customer",
    isVerified: true,
  }).session(session || null);
export const bindProof = async (recordId, trackingHash, user, method) =>
  transaction(async (session) => {
    const record = await Recovery.findOne({
      _id: recordId,
      trackingHash,
      verifiedAt: { $ne: null },
      status: { $in: ["pending_review", "under_review", "awaiting_customer_response"] },
      expiresAt: { $gt: new Date() },
      proofMethod: { $exists: false },
    }).session(session);
    if (
      !record ||
      user.email !== record.oldEmail ||
      user.role !== "customer" ||
      !user.isActive ||
      !user.isVerified
    )
      unavailable();
    const current = await User.exists({
      ...identityFilter(user),
      role: "customer",
      isVerified: true,
    }).session(session);
    if (!current) unavailable();
    record.user = user._id;
    record.sessionVersion = user.sessionVersion ?? 0;
    record.proofMethod = method;
    record.proofAt = new Date();
    await transition(
      record,
      record.status === "awaiting_customer_response" ? "under_review" : record.status,
      "identity_proved",
      user._id,
      session,
    );
  });

const expireRecord = async (id) =>
  transaction(async (session) => {
    const record = await Recovery.findOne({
      _id: id,
      status: { $in: ACTIVE_RECOVERY_STATUSES },
      $or: [
        { expiresAt: { $lte: new Date() } },
        { status: "pending_email_verification", verifyUntil: { $lte: new Date() } },
      ],
    }).session(session);
    if (!record) return;
    record.resolvedAt = new Date();
    await transition(record, "expired", "expired", null, session);
  });
const startHold = async (id) =>
  transaction(async (session) => {
    const record = await Recovery.findOne({
      _id: id,
      status: "awaiting_notice",
      expiresAt: { $gt: new Date() },
    }).session(session);
    if (!record) return;
    const notice = await EmailOutbox.findOne({
      eventKey: record.noticeKey,
    }).session(session);
    if (notice?.status === "permanent_failure") {
      record.resolvedAt = new Date();
      await transition(record, "cancelled", "warning_delivery_failed", null, session);
      return;
    }
    if (notice?.status !== "sent" || !notice.sentAt) return;
    record.noticeSentAt = notice.sentAt;
    record.holdUntil = new Date(
      Math.max(Date.now(), notice.sentAt.getTime()) + record.holdHours * 3_600_000,
    );
    if (record.holdUntil >= record.expiresAt) {
      record.resolvedAt = new Date();
      await transition(record, "expired", "insufficient_hold_time", null, session);
      return;
    }
    await transition(record, "security_hold", "hold_started", null, session);
  });
const complete = async (id) => {
  // Prepare a new unusable local password; recovery never preserves potentially compromised credentials.
  const password = await bcrypt.hash(issueSecret().raw, Number(process.env.SALT) || 10);
  try {
    await transaction(async (session) => {
      const record = await Recovery.findById(id).session(session);
      if (!record || !canComplete(record)) return;
      const current = await userForRecord(record, session);
      const reviewer = await User.exists({
        _id: record.reviewer,
        isActive: true,
        isVerified: true,
        role: "admin",
      }).session(session);
      const approver = await User.exists({
        _id: record.approver,
        role: "superAdmin",
        isVerified: true,
        isActive: true,
      }).session(session);
      if (
        !current ||
        !reviewer ||
        !approver ||
        (await User.exists({ email: record.newEmail }).session(session))
      ) {
        record.resolvedAt = new Date();
        await transition(record, "rejected", "identity_or_approval_changed", null, session);
        return;
      }
      const updated = await User.findOneAndUpdate(
        { ...identityFilter(current), role: "customer", isVerified: true },
        {
          $set: { email: record.newEmail, isVerified: true, password, passwordConfigured: false },
          $unset: { googleId: 1 },
          $inc: { sessionVersion: 1 },
        },
        { new: true, session, runValidators: true },
      );
      if (!updated) return;
      await PasswordResetToken.deleteMany({ user: record.user }).session(session);
      await EmailVerificationToken.deleteMany({ user: record.user }).session(session);
      await EmailChangeRequest.deleteMany({ user: record.user }).session(session);
      const message = `Nriju account recovery ${record.reference} was completed. All previous sign-in credentials, sessions and recovery links have been invalidated. If unexpected, contact Nriju support immediately.`;
      await queueEmail(
        record,
        "completed-old",
        recoveryEmail(record.oldEmail, "Nriju account recovery completed", message),
        session,
      );
      await queueEmail(
        record,
        "completed-new",
        recoveryEmail(
          record.newEmail,
          "Set your new Nriju password",
          `${message} Request a new password using your new email address.`,
          `${process.env.CLIENT_URL.replace(/\/$/, "")}/forgot-password`,
          "Set a new password",
        ),
        session,
      );
      record.resolvedAt = new Date();
      await transition(record, "completed", "completed", null, session);
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    // The unique User.email index is the final protection against a concurrent signup.
    await transaction(async (session) => {
      const record = await Recovery.findOne({ _id: id, status: "security_hold" }).session(session);
      if (!record || !(await User.exists({ email: record.newEmail }).session(session))) return;
      record.resolvedAt = new Date();
      await transition(record, "rejected", "new_email_unavailable", null, session);
    });
  }
};
// * Prevent overlapping recovery worker runs in this process.
let running = false;

export const processAccountRecoveries = async () => {
  if (running) return;
  running = true;
  try {
    const now = new Date();
    const expired = await Recovery.find({
      status: { $in: ACTIVE_RECOVERY_STATUSES },
      $or: [
        { expiresAt: { $lte: now } },
        { status: "pending_email_verification", verifyUntil: { $lte: now } },
      ],
    })
      .select("_id")
      .limit(50)
      .lean();
    for (const item of expired) await expireRecord(item._id);
    if (!recoveryEnabled() || !process.env.BREVO_API_KEY) return;
    const awaiting = await Recovery.find({ status: "awaiting_notice", expiresAt: { $gt: now } })
      .select("_id")
      .limit(50)
      .lean();
    for (const item of awaiting) await startHold(item._id);
    const due = await Recovery.find({
      status: "security_hold",
      holdUntil: { $lte: now },
      expiresAt: { $gt: now },
    })
      .select("_id")
      .limit(20)
      .lean();
    for (const item of due) await complete(item._id);
  } finally {
    running = false;
  }
};
export const startAccountRecoveryWorker = () => {
  const run = () =>
    processAccountRecoveries().catch((error) =>
      console.error("Account recovery worker failed:", error.name),
    );
  run();
  setInterval(run, 30_000).unref();
};
