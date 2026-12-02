import { CheckCircle2, Clock, ShieldCheck, Mail, AlertCircle, LoaderCircle } from "lucide-react";

export const RECOVERY_LABELS = {
  pending_email_verification: "Verify new email",
  pending_review: "Awaiting review",
  under_review: "Under review",
  awaiting_customer_response: "Action needed",
  awaiting_approval: "Awaiting approval",
  awaiting_notice: "Preparing security notice",
  security_hold: "Security hold",
  disputed: "Disputed",
  completed: "Completed",
  rejected: "Rejected",
  cancelled: "Cancelled",
  expired: "Expired",
};
export const REVIEW_STATES = ["pending_review", "under_review", "awaiting_customer_response"];
export const CLOSED_STATES = ["completed", "rejected", "cancelled", "expired", "disputed"];
const STATUS_STYLES = {
  completed: "bg-success-soft text-success",
  disputed: "bg-error-soft text-destructive",
  rejected: "bg-error-soft text-destructive",
  expired: "bg-background-soft text-text-secondary",
  cancelled: "bg-background-soft text-text-secondary",
  awaiting_customer_response: "bg-accent-soft text-primary",
};
export const recoveryDate = (value) =>
  value
    ? new Date(value).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })
    : "Not scheduled";
export const errorMessage = (error) =>
  error?.response?.data?.code === "UNTRUSTED_CLIENT_ORIGIN"
    ? "This website address is not approved for secure verification. Open Nriju at an approved address or contact your system administrator."
    : error?.response?.data?.message || "Something went wrong. Please try again.";
export const RecoveryStatus = ({ status }) => (
  <span
    className={`inline-flex items-center rounded-chip px-2.5 py-1 text-xs font-medium ${STATUS_STYLES[status] || "bg-accent-soft text-primary"}`}
  >
    {RECOVERY_LABELS[status] || "Unknown status"}
  </span>
);
export const RecoveryLoading = ({ label = "Loading recovery details…" }) => (
  <div
    role="status"
    className="flex min-h-28 items-center justify-center gap-3 rounded-card border border-border-soft bg-background p-5 text-sm font-semibold text-primary"
  >
    <LoaderCircle className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
    {label}
  </div>
);
export const RecoveryError = ({ message }) =>
  message ? (
    <div
      role="alert"
      className="flex gap-2 rounded-card border border-error-border bg-error-soft p-4 text-sm leading-6 text-destructive"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      {message}
    </div>
  ) : null;
export const RecoveryField = ({ label, required, children }) => (
  <label className="block space-y-2">
    <span className="block text-sm font-semibold text-text">
      {label}
      {required && <span className="ml-1 text-destructive">*</span>}
    </span>
    {children}
  </label>
);
const STEPS = [
  { label: "New email confirmed", icon: Mail },
  { label: "Existing identity verified", icon: ShieldCheck },
  { label: "Independent staff approval", icon: ShieldCheck },
  { label: "Security hold", icon: Clock },
  { label: "Account recovered", icon: CheckCircle2 },
];
export const RecoveryTimeline = ({ record }) => {
  // * Recovery milestones and the next unfinished step.
  const approvalStates = ["awaiting_notice", "security_hold", "completed"];
  const holdStates = ["security_hold", "completed"];
  const done = [
    record.verified,
    Boolean(record.proofMethod),
    approvalStates.includes(record.status),
    holdStates.includes(record.status),
    record.status === "completed",
  ];
  const next = done.indexOf(false);
  return (
    <ol className="space-y-3">
      {STEPS.map(({ label, icon: Icon }, index) => (
        <li
          key={label}
          className="flex items-center gap-3 rounded-xl border border-border-soft bg-background-soft p-3"
        >
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${done[index] ? "bg-success-soft text-success" : next === index && !CLOSED_STATES.includes(record.status) ? "bg-primary text-on-accent" : "bg-background text-text-secondary"}`}
          >
            {done[index] ? <CheckCircle2 className="h-5 w-5" /> : <Icon className="h-4 w-4" />}
          </span>
          {/* Recovery step details */}
          <div className="flex-1">
            <p className="text-sm font-semibold text-text">{label}</p>
            <p className="text-xs text-text-secondary">
              {done[index]
                ? "Confirmed"
                : next === index && !CLOSED_STATES.includes(record.status)
                  ? "In progress"
                  : "Not completed"}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
};
