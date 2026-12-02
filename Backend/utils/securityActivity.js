// Safe, deliberately narrow activity summaries. Never pass request bodies,
// tokens, email addresses, passwords, authenticator codes or review notes.
const RECOVERY_ACTIONS = {
  submitted: "Account recovery request submitted",
  warning_delivery_failed: "Recovery cancelled because the security warning could not be sent",
  verification_delivery_failed: "Recovery cancelled because verification delivery failed",
  new_email_verified: "New recovery email verified",
  identity_proved: "Existing account identity verified",
  customer_message: "Customer responded to a recovery request",
  customer_cancelled: "Customer cancelled the recovery request",
  old_email_disputed: "Recovery request disputed through the previous mailbox",
  claimed: "Recovery request claimed for review",
  review_released: "Recovery review assignment released",
  information_requested: "Additional recovery information requested",
  recommended: "Recovery recommended for approval",
  approved: "Recovery approved by Super Admin",
  rejected: "Recovery request rejected",
  expired: "Recovery request expired",
  insufficient_hold_time: "Recovery expired because the security hold could not be completed",
  hold_started: "Recovery security hold started",
  identity_or_approval_changed: "Recovery rejected because identity or approval changed",
  new_email_unavailable: "Recovery rejected because the new email became unavailable",
  completed: "Account recovery completed",
};
const STAFF_ACTIONS = {
  authenticator_enrolled: "Connected a staff authenticator",
  authenticator_replaced: "Replaced a staff authenticator",
  emergency_code_used: "Used an emergency authenticator recovery code",
  recovery_codes_regenerated: "Regenerated staff emergency recovery codes",
};
export const recoveryActivity = (record, action, actor, role, fromStatus) => ({
  ...(actor ? { user: actor } : {}),
  ...(role ? { actorRole: role } : {}),
  action: `recovery.${action}`,
  entity: "account_recovery",
  entityId: record._id,
  entityName: record.reference,
  actionType:
    action === "submitted" ? "create" : fromStatus !== record.status ? "status_toggle" : "update",
  description: `${RECOVERY_ACTIONS[action] || "Account recovery updated"} (${record.reference}).`,
  ...(fromStatus !== record.status
    ? { changes: [{ field: "status", from: fromStatus ?? null, to: record.status }] }
    : {}),
  ...(record.user ? { targetUser: String(record.user), targetUserRole: "customer" } : {}),
});
export const staffActivity = (user, event) =>
  STAFF_ACTIONS[event]
    ? {
        user: user._id,
        actorRole: user.role,
        action: `staff.${event}`,
        entity: "staff_authenticator",
        entityId: user._id,
        entityName: "Staff authenticator",
        actionType: event === "authenticator_enrolled" ? "create" : "update",
        description: `${STAFF_ACTIONS[event]}.`,
      }
    : null;
export const accountActivity = (user, action, description) => ({
  user: user._id,
  actorRole: user.role,
  action,
  entity: "account_security",
  entityId: user._id,
  entityName: "Account security",
  actionType: "update",
  description,
});
export const receiptActivity = (receipt, order) => ({
  actorRole: "system",
  action: "receipt.issued",
  entity: "payment_receipt",
  entityId: receipt._id,
  entityName: receipt.snapshot.receiptNumber,
  actionType: "create",
  description: `Issued payment receipt ${receipt.snapshot.receiptNumber} for order ${order.orderNumber}.`,
  ...(order.user ? { targetUser: String(order.user) } : {}),
});
export const recipientName = (value) =>
  typeof value === "string" && value.trim() ? value.trim() : "Nriju account holder";
