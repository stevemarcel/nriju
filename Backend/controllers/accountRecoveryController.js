import { staffContext, consumeStaffGrant } from "../services/staffAuthenticatorService.js";
import asyncHandler from "express-async-handler";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import Recovery from "../models/AccountRecoveryRequest.js";
import Audit from "../models/AccountRecoveryAudit.js";
import User from "../models/User.js";
import { sendEmail } from "../services/emailService.js";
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
import {
  ACTIVE_RECOVERY_STATUSES,
  REVIEW_STATUSES,
  DISPUTABLE_STATUSES,
  RECOVERY_STATUSES,
  recoveryConfig,
  recoveryEnabled,
  availableStaffActions,
} from "../utils/accountRecoveryPolicy.js";
import {
  requireRecoveryEnabled,
  unavailable,
  safeText,
  recoveryEmail,
  transaction,
  recordEvent,
  transition,
  queueEmail,
  quota,
  userForRecord,
  bindProof,
} from "../services/accountRecoveryService.js";

// ? Return the standard successful recovery response.
const json = (res, data, message) => res.json({ success: true, data, message });
// ? Validate and hash a recovery secret.
const tokenHash = (token) => {
  if (!validToken(token)) unavailable();
  return hashToken(token);
};
// ? Build a lookup for an unexpired tracking token.
const requestFilter = (token) => ({
  trackingHash: tokenHash(token),
  expiresAt: { $gt: new Date() },
});
// ? Expose only the customer-facing recovery details.
const publicData = (record) => ({
  reference: record.reference,
  status:
    record.expiresAt <= new Date() && ACTIVE_RECOVERY_STATUSES.includes(record.status)
      ? "expired"
      : record.status,
  newEmail: record.newEmail,
  verified: Boolean(record.verifiedAt),
  proofMethod: record.proofMethod || null,
  holdUntil: record.holdUntil,
  expiresAt: record.expiresAt,
  messages: record.verifiedAt ? record.messages : [],
});
// ? Load an eligible tracked request and check verification state.
const findTracked = async (token, session, requireVerified = true) => {
  const record = await Recovery.findOne({
    trackingHash: tokenHash(token),
    ...(requireVerified ? { verifiedAt: { $ne: null } } : {}),
  }).session(session || null);
  if (
    !record ||
    record.expiresAt <= new Date() ||
    (!record.verifiedAt && record.verifyUntil <= new Date())
  )
    unavailable();
  return record;
};
// ? Reject invalid recovery identifiers.
const assertId = (id) => {
  if (!mongoose.isValidObjectId(id)) fail(404, "Recovery request not found.");
};
// * Non-enumerating submission response.
const GENERIC =
  "If your submission can be processed, you will receive a link at the new email address. Check your inbox and spam folder.";
// A syntactically valid bcrypt digest for timing equalization on unknown accounts.
const DUMMY_PASSWORD_HASH = "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

// @DESCRIPTION Submit a customer account recovery request
// @ROUTE       POST /api/v1/recovery
// @ACCESS      Public
const submitRecovery = asyncHandler(async (req, res) => {
  requireRecoveryEnabled();
  const oldEmail = normalizeEmail(req.body.oldEmail),
    newEmail = normalizeEmail(req.body.newEmail);
  const name = safeText(req.body.name, 120),
    reason = safeText(req.body.reason);
  if (
    !validEmail(oldEmail) ||
    !validEmail(newEmail) ||
    oldEmail === newEmail ||
    !name ||
    reason.length < 10
  )
    fail(400, "Enter two different valid emails, your name and a brief explanation.");
  const config = recoveryConfig();
  await quota("submission-inbox", newEmail, 3, 3_600_000);
  const secret = issueSecret(),
    now = Date.now();
  // No account lookup here: existing and nonexistent addresses receive the same flow.
  const record = await transaction(async (session) => {
    const [created] = await Recovery.create(
      [
        {
          reference: `NRJ-RCV-${randomBytes(8).toString("hex").toUpperCase()}`,
          oldEmail,
          newEmail,
          name,
          reason,
          trackingHash: secret.hash,
          verifyUntil: new Date(now + config.linkMinutes * 60_000),
          expiresAt: new Date(now + config.expiryDays * 86_400_000),
          purgeAt: new Date(now + 90 * 86_400_000),
        },
      ],
      { session },
    );
    await recordEvent(created, "submitted", null, null, session);
    return created;
  });
  try {
    await sendEmail(
      recoveryEmail(
        newEmail,
        "Verify your Nriju recovery request",
        `You requested Nriju account recovery (${record.reference}). Confirm this new email within ${config.linkMinutes} minutes. Keep the link private; it also lets you track your request. If unexpected, ignore it.`,
        clientLink("/account-recovery/status", secret.raw),
        "Verify and track request",
      ),
    );
  } catch {
    // No distinction by existing account. Failed sends are recorded without leaking provider errors.
    await transaction(async (session) => {
      const pending = await Recovery.findOne({
        _id: record._id,
        status: "pending_email_verification",
      }).session(session);
      if (pending) {
        pending.resolvedAt = new Date();
        await transition(pending, "cancelled", "verification_delivery_failed", null, session);
      }
    });
  }
  res.status(202).json({ success: true, message: GENERIC });
});

// @DESCRIPTION Return recovery status for a tracking token
// @ROUTE       POST /api/v1/recovery/status
// @ACCESS      Public (valid tracking token)
const recoveryStatus = asyncHandler(async (req, res) => {
  const record = await findTracked(req.body.token, null, false);
  json(res, publicData(record));
});
// @DESCRIPTION Verify the new recovery email address
// @ROUTE       POST /api/v1/recovery/verify
// @ACCESS      Public (valid verification tracking token)
const verifyRecoveryEmail = asyncHandler(async (req, res) => {
  requireRecoveryEnabled();
  const data = await transaction(async (session) => {
    const record = await Recovery.findOne({
      ...requestFilter(req.body.token),
      status: "pending_email_verification",
      verifyUntil: { $gt: new Date() },
    }).session(session);
    if (!record) unavailable();
    record.verifiedAt = new Date();
    await transition(record, "pending_review", "new_email_verified", null, session);
    return publicData(record);
  });
  json(res, data);
});
// @DESCRIPTION Record proof of the existing account password
// @ROUTE       POST /api/v1/recovery/proof/password
// @ACCESS      Public (verified recovery tracking token and existing password)
const provePassword = asyncHandler(async (req, res) => {
  requireRecoveryEnabled();
  const record = await findTracked(req.body.token);
  if (!REVIEW_STATUSES.includes(record.status) || record.proofMethod) unavailable();
  await quota("customer-password", record.oldEmail, recoveryConfig().maxAttempts);
  const password = req.body.password;
  if (typeof password !== "string" || !password || Buffer.byteLength(password, "utf8") > 72)
    fail(400, "Could not verify your existing credential.");
  const user = await User.findOne({
    email: record.oldEmail,
    role: "customer",
    isActive: true,
    isVerified: true,
  }).select("+password");
  const matches = await bcrypt.compare(password, user?.password || DUMMY_PASSWORD_HASH);
  if (!user || !matches) fail(400, "Could not verify your existing credential.");
  await bindProof(record._id, tokenHash(req.body.token), user, "password");
  json(res, null, "Identity proof recorded.");
});

// @DESCRIPTION Prepare a browser session for Google recovery proof
// @ROUTE       POST /api/v1/recovery/google/prepare
// @ACCESS      Public (verified recovery tracking token)
const prepareGoogleProof = asyncHandler(async (req, res) => {
  requireRecoveryEnabled();
  const record = await findTracked(req.body.token);
  if (!REVIEW_STATUSES.includes(record.status) || record.proofMethod) unavailable();
  await quota("customer-google", record.oldEmail, recoveryConfig().maxAttempts);
  if (req.session.recoveryProof?.started && req.session.recoveryProof.expiresAt > Date.now())
    fail(
      409,
      "A Google verification is already in progress in this browser. Finish it or try again in ten minutes.",
    );
  req.session.recoveryProof = {
    id: String(record._id),
    trackingHash: tokenHash(req.body.token),
    expiresAt: Date.now() + 10 * 60_000,
  };
  await new Promise((resolve, reject) =>
    req.session.save((error) => (error ? reject(error) : resolve())),
  );
  json(res, null);
});
// @DESCRIPTION Guard Google recovery proof routes with the prepared browser session
// @ROUTE       GET /api/v1/recovery/google or GET /api/v1/recovery/google/callback
// @ACCESS      Public (valid recovery proof session; Google configured)
const requireGoogleProofSession = (req, res, next) => {
  if (
    !recoveryEnabled() ||
    !req.session?.recoveryProof ||
    req.session.recoveryProof.expiresAt <= Date.now()
  )
    return res.redirect(`${process.env.CLIENT_URL}/account-recovery/status?google=failed`);
  if (req.path === "/google") {
    if (req.session.recoveryProof.started)
      return res.redirect(
        `${process.env.CLIENT_URL.replace(/\/$/, "")}/account-recovery/status?google=failed`,
      );
    req.session.recoveryProof.started = true;
  } else if (!req.session.recoveryProof.started)
    return res.redirect(
      `${process.env.CLIENT_URL.replace(/\/$/, "")}/account-recovery/status?google=failed`,
    );
  next();
};
// @DESCRIPTION Bind verified Google identity to the recovery request
// @ROUTE       GET /api/v1/recovery/google/callback
// @ACCESS      Public (valid recovery proof session; Google identity required for success)
const finishGoogleProof = asyncHandler(async (req, res) => {
  const proof = req.session?.recoveryProof;
  if (req.session) {
    delete req.session.recoveryProof;
    await new Promise((resolve, reject) =>
      req.session.save((error) => (error ? reject(error) : resolve())),
    );
  }
  let success = false;
  try {
    requireRecoveryEnabled();
    if (proof && proof.expiresAt > Date.now() && req.user?.recoveryGoogleId) {
      const user = await User.findOne({
        googleId: req.user.recoveryGoogleId,
        role: "customer",
        isActive: true,
        isVerified: true,
      });
      if (user) {
        await bindProof(proof.id, proof.trackingHash, user, "google");
        success = true;
      }
    }
  } catch {
    /* Generic failure; do not expose account existence or provider identifiers. */
  }
  res.redirect(
    `${process.env.CLIENT_URL.replace(/\/$/, "")}/account-recovery/status?google=${success ? "confirmed" : "failed"}`,
  );
});

// @DESCRIPTION Send a customer message on a recovery request
// @ROUTE       POST /api/v1/recovery/message
// @ACCESS      Public (verified recovery tracking token)
const customerMessage = asyncHandler(async (req, res) => {
  requireRecoveryEnabled();
  const text = safeText(req.body.message);
  if (!text) fail(400, "Enter a message.");
  await transaction(async (session) => {
    const record = await findTracked(req.body.token, session);
    if (!REVIEW_STATUSES.includes(record.status) || record.messages.length >= 30) unavailable();
    record.messages.push({ from: "customer", text });
    await transition(
      record,
      record.status === "awaiting_customer_response" ? "under_review" : record.status,
      "customer_message",
      null,
      session,
    );
  });
  json(res, null, "Message sent.");
});
// @DESCRIPTION Cancel an eligible recovery request
// @ROUTE       POST /api/v1/recovery/cancel
// @ACCESS      Public (verified recovery tracking token)
const cancelRecovery = asyncHandler(async (req, res) => {
  await transaction(async (session) => {
    const record = await findTracked(req.body.token, session);
    if (!ACTIVE_RECOVERY_STATUSES.includes(record.status) || record.status === "disputed")
      unavailable();
    record.resolvedAt = new Date();
    await transition(record, "cancelled", "customer_cancelled", null, session);
  });
  json(res, null, "Recovery cancelled.");
});
// @DESCRIPTION Dispute recovery using the old email warning link
// @ROUTE       POST /api/v1/recovery/dispute
// @ACCESS      Public (valid dispute token)
const disputeRecovery = asyncHandler(async (req, res) => {
  const hash = tokenHash(req.body.token);
  await transaction(async (session) => {
    const record = await Recovery.findOne({
      disputeHash: hash,
      status: { $in: DISPUTABLE_STATUSES },
      expiresAt: { $gt: new Date() },
    }).session(session);
    if (!record) unavailable();
    await transition(record, "disputed", "old_email_disputed", null, session);
  });
  json(res, null, "Recovery has been stopped. Contact support to investigate.");
});

// * Exclude recovery secrets from staff projections.
const staffProjection = "-trackingHash -disputeHash -noticeKey";
// @DESCRIPTION List verified recovery requests for staff review
// @ROUTE       GET /api/v1/recovery/admin
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const listRecoveries = asyncHandler(async (req, res) => {
  const status = safeText(req.query.status, 40),
    search = safeText(req.query.search, 120);
  const filter = { verifiedAt: { $ne: null } };
  if (RECOVERY_STATUSES.includes(status)) filter.status = status;
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { reference: { $regex: escaped, $options: "i" } },
      { oldEmail: { $regex: escaped, $options: "i" } },
      { newEmail: { $regex: escaped, $options: "i" } },
    ];
  }
  const page = Math.max(1, Math.min(10000, parseInt(req.query.page, 10) || 1)),
    limit = 20;
  const [rows, total, counts] = await Promise.all([
    Recovery.find(filter)
      .select(
        "reference status oldEmail newEmail proofMethod reviewer approver createdAt expiresAt holdUntil",
      )
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Recovery.countDocuments(filter),
    Recovery.aggregate([
      { $match: { verifiedAt: { $ne: null } } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
  ]);
  json(res, {
    rows,
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
    counts,
    enabled: recoveryEnabled(),
  });
});
// @DESCRIPTION Return recovery details, audit and available staff actions
// @ROUTE       GET /api/v1/recovery/admin/:id
// @ACCESS      Admin or Super Admin (staff authenticator enrolled)
const recoveryDetail = asyncHandler(async (req, res) => {
  assertId(req.params.id);
  const record = await Recovery.findOne({ _id: req.params.id, verifiedAt: { $ne: null } })
    .select(staffProjection)
    .lean();
  if (!record) fail(404, "Recovery request not found.");
  const audit = await Audit.find({ request: record._id })
    .sort({ createdAt: 1 })
    .select("action actor fromStatus toStatus createdAt")
    .populate("actor", "name role")
    .limit(200)
    .lean();
  json(res, {
    record,
    audit,
    enabled: recoveryEnabled(),
    allowedActions: recoveryEnabled() ? availableStaffActions(record, req.user) : [],
  });
});
// ? Revalidate staff identity and serialize security-sensitive mutations.
const checkedStaff = async (actor, session) =>
  User.findOneAndUpdate(
    { ...identityFilter(actor), role: actor.role, isVerified: true },
    { $inc: { staffVerificationSerial: 1 } },
    { session, timestamps: false },
  );
// @DESCRIPTION Execute an allowed staff recovery action
// @ROUTE       POST /api/v1/recovery/admin/:id/action
// @ACCESS      Admin or Super Admin (enrolled; action-specific role and step-up checks)
const staffAction = asyncHandler(async (req, res) => {
  requireRecoveryEnabled();
  assertId(req.params.id);
  const action = safeText(req.body.action, 40),
    note = safeText(req.body.note);
  const stepUpActions = ["recommend", "approve", "reject"];
  const permitted = ["claim", "request_info", "release_review", ...stepUpActions];
  if (!permitted.includes(action)) fail(400, "Invalid recovery action.");
  if (["claim", "recommend"].includes(action) && req.user.role !== "admin")
    fail(403, "Only regular Admins can claim or recommend recovery requests.");
  if (["approve", "release_review"].includes(action) && req.user.role !== "superAdmin")
    fail(403, "Super Admin authorization is required.");
  if (!["claim", "release_review"].includes(action) && note.length < 10)
    fail(400, "Provide a clear reason or message (at least 10 characters).");
  const actor = req.user;
  await transaction(async (session) => {
    if (!(await checkedStaff(actor, session))) fail(403, "Staff session changed. Sign in again.");
    const record = await Recovery.findOne({
      _id: req.params.id,
      verifiedAt: { $ne: null },
      expiresAt: { $gt: new Date() },
      status: { $in: ACTIVE_RECOVERY_STATUSES },
    }).session(session);
    if (!record) unavailable();
    if (!availableStaffActions(record, actor).includes(action))
      fail(403, "This action is not available for your role or the current request state.");
    if (stepUpActions.includes(action))
      await consumeStaffGrant(
        staffContext(req),
        req.body.grant,
        `recovery:${action}`,
        String(record._id),
        session,
      );
    if (action === "claim") {
      record.reviewer = actor._id;
      await transition(
        record,
        record.status === "awaiting_customer_response" ? record.status : "under_review",
        "claimed",
        actor._id,
        session,
      );
      return;
    }
    if (action === "release_review") {
      // Recover a legacy self-assignment without granting approval or losing the conversation.
      record.reviewer = undefined;
      record.reviewNote = undefined;
      await transition(
        record,
        record.status === "awaiting_customer_response" ? record.status : "pending_review",
        "review_released",
        actor._id,
        session,
      );
      return;
    }
    if (action === "request_info") {
      // Further questions after a recommendation require a fresh Admin recommendation.
      if (record.status === "awaiting_approval") record.reviewNote = undefined;
      record.messages.push({ from: "support", text: note });
      await transition(
        record,
        "awaiting_customer_response",
        "information_requested",
        actor._id,
        session,
      );
      await queueEmail(
        record,
        `message-${record.messages.length}`,
        recoveryEmail(
          record.newEmail,
          "Nriju recovery needs your response",
          `Support has requested information for ${record.reference}. Reopen your private original tracking link to respond. Do not send passwords or security codes.`,
        ),
        session,
      );
      return;
    }
    if (action === "recommend") {
      if (!(await userForRecord(record, session)))
        fail(409, "Verified existing-account proof and assigned reviewer are required.");
      record.reviewNote = note;
      await transition(record, "awaiting_approval", "recommended", actor._id, session);
      return;
    }
    if (action === "approve") {
      if (!(await userForRecord(record, session)))
        fail(409, "Independent approval and valid identity proof are required.");
      if (
        !(await User.exists({
          _id: record.reviewer,
          role: "admin",
          isVerified: true,
          isActive: true,
        }).session(session))
      )
        fail(409, "The reviewer is no longer authorized.");
      if (await User.exists({ email: record.newEmail }).session(session))
        fail(409, "The requested new address is unavailable.");
      const { holdHours } = recoveryConfig();
      if (record.expiresAt.getTime() - Date.now() <= holdHours * 3_600_000)
        fail(409, "Not enough time remains for the security hold. Start a new request.");
      const secret = issueSecret();
      record.approver = actor._id;
      record.approvalNote = note;
      record.holdHours = holdHours;
      record.disputeHash = secret.hash;
      record.noticeKey = `email:security:recovery:${record._id}:old-warning`;
      await queueEmail(
        record,
        "old-warning",
        recoveryEmail(
          record.oldEmail,
          "Important: Nriju account recovery requested",
          `A recovery request (${record.reference}) was approved. Your email will remain unchanged for at least ${holdHours} hours after this notice is sent. If you did not request this, stop the recovery using the link.`,
          clientLink("/account-recovery/dispute", secret.raw),
          "Report unauthorized recovery",
        ),
        session,
      );
      await transition(record, "awaiting_notice", "approved", actor._id, session);
      await queueEmail(
        record,
        "approved-new",
        recoveryEmail(
          record.newEmail,
          "Nriju recovery approved",
          `Your request ${record.reference} was approved. The security hold will start after the warning email is accepted. Check your private tracking link for updates.`,
        ),
        session,
      );
      return;
    }
    // A reviewer may reject their assigned case before approval. A Super Admin can reject any pending/disputed case.
    record.approvalNote = note;
    record.resolvedAt = new Date();
    await transition(record, "rejected", "rejected", actor._id, session);
    await queueEmail(
      record,
      "rejected-new",
      recoveryEmail(
        record.newEmail,
        "Nriju recovery request closed",
        `Your request ${record.reference} was closed without changing the account. Contact support with your reference if necessary.`,
      ),
      session,
    );
  });
  json(res, null, "Recovery request updated.");
});

export {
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
};
