import ActivityLog from "../models/ActivityLog.js";
import { accountActivity } from "../utils/securityActivity.js";
import { recordActivity } from "../utils/activityUtils.js";
import mongoose from "mongoose";
import asyncHandler from "express-async-handler";
import User from "../models/User.js";
import EmailChangeRequest from "../models/EmailChangeRequest.js";
import EmailVerificationToken from "../models/EmailVerificationToken.js";
import PasswordResetToken from "../models/PasswordResetToken.js";
import EmailOutbox from "../models/EmailOutbox.js";
import { sendEmail } from "../services/emailService.js";
import { renderEmail } from "../services/emailTemplates.js";
import { createUserNotification } from "../services/notificationService.js";
import {
  clientLink,
  fail,
  hashToken,
  identityFilter,
  issueSecret,
  normalizeEmail,
  validEmail,
  validToken,
} from "../utils/authSecurity.js";

// * Email change approval lifetime.
const EXPIRY_MS = 30 * 60 * 1000;
// * Minimum interval between email change requests.
const COOLDOWN_MS = 60 * 1000;
// ? Return a generic unavailable email-change error.
const unavailable = () =>
  fail(
    400,
    "This link is invalid, expired, or already used. Start a new request from your account.",
  );
// ? Build the pending email-change request filter.
const pendingFor = (user) => ({
  user: user._id,
  oldEmail: user.email,
  sessionVersion: user.sessionVersion ?? 0,
  expiresAt: { $gt: new Date() },
});
// ? Build the approval email for the requested address.
const approvalEmail = (request, side, raw) => {
  const url = clientLink("/confirm-email-change", raw);
  const to = side === "old" ? request.oldEmail : request.newEmail;
  return {
    to,
    ...renderEmail({
      subject: side === "old" ? "Approve your Nriju email change" : "Verify your new Nriju email",
      heading: side === "old" ? "Approve your email change" : "Confirm your new email address",
      paragraphs: [
        `A request was made to change the Nriju account email from ${request.oldEmail} to ${request.newEmail}.`,
        "Your current email stays active until both addresses confirm the change.",
      ],
      details: "Both inboxes must approve within 30 minutes.",
      action: { url, label: "Review and confirm email change" },
      notice:
        "Confirm only if you personally requested this change. If unexpected, do not approve; secure your account and contact Nriju support.",
    }),
  };
};

// @DESCRIPTION Get the current account email change status
// @ROUTE       GET /api/v1/auth/email-change
// @ACCESS      Authenticated (verified account)
const getEmailChange = asyncHandler(async (req, res) => {
  const record = await EmailChangeRequest.findOne(pendingFor(req.user)).select(
    "newEmail oldConfirmed newConfirmed expiresAt",
  );
  res.json({ success: true, data: record });
});

// @DESCRIPTION Request an email change and send approval links
// @ROUTE       POST /api/v1/auth/email-change
// @ACCESS      Authenticated (verified account)
const requestEmailChange = asyncHandler(async (req, res) => {
  const user = req.user;
  const newEmail = normalizeEmail(req.body.email);
  if (!user.isVerified) fail(403, "Verify your current email first.");
  if (!validEmail(newEmail) || newEmail === user.email)
    fail(400, "Enter a different, valid email address.");
  if (!process.env.BREVO_API_KEY)
    fail(503, "Email delivery is unavailable. Please try again later.");
  if (await User.exists({ email: newEmail }))
    fail(409, "That email cannot be used. Choose another address.");
  const old = issueSecret();
  const next = issueSecret();
  const now = new Date();
  // Unique user index plus cooldown: overlapping requests cannot issue two active pairs.
  let record;
  try {
    record = await EmailChangeRequest.findOneAndUpdate(
      {
        user: user._id,
        $or: [
          { updatedAt: { $lte: new Date(now.getTime() - COOLDOWN_MS) } },
          { expiresAt: { $lte: now } },
        ],
      },
      {
        $set: {
          oldEmail: user.email,
          newEmail,
          sessionVersion: user.sessionVersion ?? 0,
          oldTokenHash: old.hash,
          newTokenHash: next.hash,
          oldConfirmed: false,
          newConfirmed: false,
          expiresAt: new Date(now.getTime() + EXPIRY_MS),
        },
      },
      { upsert: true, returnDocument: "after", runValidators: true },
    );
  } catch (error) {
    if (error.code === 11000)
      fail(429, "Wait at least one minute before requesting another change.");
    throw error;
  }
  try {
    await sendEmail(approvalEmail(record, "old", old.raw));
    await sendEmail(approvalEmail(record, "new", next.raw));
  } catch {
    await EmailChangeRequest.deleteOne({ _id: record._id, oldTokenHash: old.hash });
    fail(
      502,
      "Could not send both confirmation emails. Check the request status and try again if necessary.",
    );
  }
  recordActivity(req, {
    action: "email_change.requested",
    entity: "account_security",
    entityId: user._id,
    entityName: "Account security",
    actionType: "update",
    description: "requested an email address change",
  });
  res.json({ success: true, message: "Confirmation links sent to both addresses." });
});

// @DESCRIPTION Cancel the current account email change request
// @ROUTE       DELETE /api/v1/auth/email-change
// @ACCESS      Authenticated (verified account)
const cancelEmailChange = asyncHandler(async (req, res) => {
  const result = await EmailChangeRequest.deleteOne(pendingFor(req.user));
  if (result.deletedCount)
    recordActivity(req, {
      action: "email_change.cancelled",
      entity: "account_security",
      entityId: req.user._id,
      entityName: "Account security",
      actionType: "update",
      description: "cancelled an email address change",
    });
  res.json({ success: true, message: "Email change cancelled." });
});

// @DESCRIPTION Return email change approval details for a valid token
// @ROUTE       POST /api/v1/auth/email-change/details
// @ACCESS      Public (valid email change token)
const getEmailChangeDetails = asyncHandler(async (req, res) => {
  const { token } = req.body;
  if (!validToken(token)) unavailable();
  const hash = hashToken(token);
  const record = await EmailChangeRequest.findOne({
    expiresAt: { $gt: new Date() },
    $or: [
      { oldTokenHash: hash, oldConfirmed: false },
      { newTokenHash: hash, newConfirmed: false },
    ],
  });
  if (
    !record ||
    !(await User.exists({
      ...identityFilter({ _id: record.user }, record.oldEmail, record.sessionVersion),
      isVerified: true,
    }))
  )
    unavailable();
  res.set("Cache-Control", "no-store");
  res.json({
    success: true,
    data: {
      oldEmail: record.oldEmail,
      newEmail: record.newEmail,
      side: record.oldTokenHash === hash ? "old" : "new",
    },
  });
});

// @DESCRIPTION Confirm an email change approval using its token
// @ROUTE       POST /api/v1/auth/email-change/confirm
// @ACCESS      Public (valid email change token)
const confirmEmailChange = asyncHandler(async (req, res) => {
  const { token } = req.body;
  if (!validToken(token)) unavailable();
  const hash = hashToken(token);
  let completed = false;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      completed = false;
      const record = await EmailChangeRequest.findOne({
        expiresAt: { $gt: new Date() },
        $or: [
          { oldTokenHash: hash, oldConfirmed: false },
          { newTokenHash: hash, newConfirmed: false },
        ],
      }).session(session);
      if (!record) unavailable();
      const user = await User.findOne({
        ...identityFilter({ _id: record.user }, record.oldEmail, record.sessionVersion),
        isVerified: true,
      }).session(session);
      if (!user) unavailable();
      if (record.oldTokenHash === hash) record.oldConfirmed = true;
      else record.newConfirmed = true;
      if (!record.oldConfirmed || !record.newConfirmed) {
        await record.save({ session });
        return;
      }
      if (await User.exists({ email: record.newEmail }).session(session))
        fail(409, "The new address cannot be used. Start a new request.");
      // CAS protects against a simultaneous password change, admin revocation, or identity update.
      const updated = await User.findOneAndUpdate(
        { ...identityFilter(user), isVerified: true },
        { $set: { email: record.newEmail, isVerified: true }, $inc: { sessionVersion: 1 } },
        { session, returnDocument: "after", runValidators: true },
      );
      if (!updated) unavailable();
      await PasswordResetToken.deleteMany({ user: user._id }).session(session);
      await EmailVerificationToken.deleteMany({ user: user._id }).session(session);
      const message =
        "Your Nriju email address was changed. Previous sessions and recovery links have been invalidated. If you did not authorize this, contact Nriju support immediately.";
      const email = renderEmail({
        subject: "Your Nriju account email changed",
        heading: "Your email address has changed",
        paragraphs: [message],
      });
      await createUserNotification(
        {
          user: user._id,
          type: "security",
          eventKey: `security:email-change:${record._id}:${record.createdAt.getTime()}:${record.expiresAt.getTime()}`,
          title: "Email address changed",
          message,
          link: "/account/profile",
          entityType: "user",
          entityId: user._id,
          email: { to: record.oldEmail, toName: user.name, ...email },
        },
        { session },
      );
      await EmailOutbox.create(
        [
          {
            eventKey: `email:email-change-new:${record._id}:${record.createdAt.getTime()}:${record.expiresAt.getTime()}`,
            user: user._id,
            to: record.newEmail,
            toName: user.name,
            ...email,
          },
        ],
        { session },
      );
      await ActivityLog.create(
        [
          accountActivity(
            user,
            "email_change.completed",
            "Account email changed after both inboxes confirmed.",
          ),
        ],
        { session },
      );
      await record.deleteOne({ session });
      completed = true;
    });
  } catch (error) {
    if (error.code === 11000) fail(409, "The new address cannot be used. Start a new request.");
    throw error;
  } finally {
    await session.endSession();
  }
  res.json({
    success: true,
    data: { completed },
    message: completed
      ? "Email changed. Sign in again."
      : "Confirmed. The other inbox must also approve.",
  });
});

export {
  getEmailChange,
  requestEmailChange,
  cancelEmailChange,
  getEmailChangeDetails,
  confirmEmailChange,
};
