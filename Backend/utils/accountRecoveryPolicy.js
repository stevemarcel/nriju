import { createHmac, timingSafeEqual } from "node:crypto";

export const ACTIVE_RECOVERY_STATUSES = [
  "pending_email_verification",
  "pending_review",
  "under_review",
  "awaiting_customer_response",
  "awaiting_approval",
  "awaiting_notice",
  "security_hold",
  "disputed",
];
export const REVIEW_STATUSES = ["pending_review", "under_review", "awaiting_customer_response"];
export const DISPUTABLE_STATUSES = ["awaiting_notice", "security_hold"];
export const TERMINAL_STATUSES = ["completed", "rejected", "cancelled", "expired"];
export const RECOVERY_STATUSES = [...ACTIVE_RECOVERY_STATUSES, ...TERMINAL_STATUSES];
export const RECOVERY_STAFF_ROLES = ["admin", "superAdmin"];
export const recoveryEnabled = () => process.env.ACCOUNT_RECOVERY_ENABLED === "true";
const integer = (key, fallback, min, max) => {
  const value = Number(process.env[key] ?? fallback);
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`Invalid ${key}`);
  return value;
};
export const recoveryConfig = () => ({
  holdHours: integer("ACCOUNT_RECOVERY_HOLD_HOURS", 48, 24, 168),
  expiryDays: integer("ACCOUNT_RECOVERY_REQUEST_EXPIRY_DAYS", 14, 10, 30),
  linkMinutes: integer("ACCOUNT_RECOVERY_LINK_EXPIRY_MINUTES", 30, 10, 60),
  maxAttempts: integer("ACCOUNT_RECOVERY_MAX_ATTEMPTS", 5, 3, 10),
});
export const canClaim = (record, role) =>
  role === "admin" && REVIEW_STATUSES.includes(record.status) && !record.reviewer;
const isAssigned = (record, actorId) =>
  Boolean(record.reviewer && actorId) && String(record.reviewer) === String(actorId);
export const canRecommend = (record, actorId, role) =>
  role === "admin" &&
  record.status === "under_review" &&
  Boolean(record.proofMethod && record.user && record.verifiedAt) &&
  isAssigned(record, actorId);
export const canApprove = (record, actorId, role) =>
  role === "superAdmin" &&
  Boolean(actorId) &&
  record.status === "awaiting_approval" &&
  Boolean(record.proofMethod && record.user && record.verifiedAt && record.reviewer) &&
  !isAssigned(record, actorId);
export const canRequestInfo = (record, actorId, role) =>
  (role === "superAdmin" &&
    (REVIEW_STATUSES.includes(record.status) || record.status === "awaiting_approval")) ||
  (role === "admin" && isAssigned(record, actorId) && REVIEW_STATUSES.includes(record.status));
// Only a legacy self-assignment can be released by the sole Super Admin, before final approval.
export const canReleaseReview = (record, actorId, role) =>
  role === "superAdmin" &&
  isAssigned(record, actorId) &&
  (REVIEW_STATUSES.includes(record.status) || record.status === "awaiting_approval");
export const canReject = (record, actorId, role) =>
  ACTIVE_RECOVERY_STATUSES.includes(record.status) &&
  (role === "superAdmin" ||
    (role === "admin" && isAssigned(record, actorId) && REVIEW_STATUSES.includes(record.status)));
export const availableStaffActions = (record, actor, now = new Date()) => {
  if (!record?.verifiedAt || !actor?._id || record.expiresAt <= now) return [];
  const { _id, role } = actor;
  const actions = [];
  if (canClaim(record, role)) actions.push("claim");
  if (canRequestInfo(record, _id, role) && (record.messages?.length ?? 0) < 30)
    actions.push("request_info");
  if (canReleaseReview(record, _id, role)) actions.push("release_review");
  if (canRecommend(record, _id, role)) actions.push("recommend");
  if (canApprove(record, _id, role)) actions.push("approve");
  if (canReject(record, _id, role)) actions.push("reject");
  return actions;
};
export const canComplete = (record, now = new Date()) =>
  record.status === "security_hold" &&
  Boolean(
    record.proofMethod &&
    record.user &&
    record.verifiedAt &&
    record.reviewer &&
    record.approver &&
    record.noticeSentAt &&
    record.holdUntil,
  ) &&
  String(record.reviewer) !== String(record.approver) &&
  record.holdUntil <= now &&
  record.expiresAt > now;

// RFC 6238 SHA-1, 6 digits, 30 second interval. Hex keys are provisioned offline.
export const totpAt = (hex, counter) => {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", Buffer.from(hex, "hex")).update(buf).digest();
  const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
};
export const matchingTotpStep = (hex, code, time = Date.now()) => {
  if (
    typeof hex !== "string" ||
    !/^[a-f0-9]{40}$/i.test(hex) ||
    typeof code !== "string" ||
    !/^\d{6}$/.test(code)
  )
    return null;
  const step = Math.floor(time / 30_000);
  for (const candidate of [step, step - 1, step + 1]) {
    if (candidate >= 0 && timingSafeEqual(Buffer.from(totpAt(hex, candidate)), Buffer.from(code)))
      return candidate;
  }
  return null;
};
