import StaffIdentityVerification from "../../components/admin/StaffIdentityVerification";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ShieldCheck, RefreshCw, Clock, UserRound, LoaderCircle } from "lucide-react";
import { ConfirmModal } from "../../components/ui/ConfirmModal";
import {
  RecoveryStatus,
  RecoveryLoading,
  RecoveryError,
  RecoveryField,
  recoveryDate,
  errorMessage,
} from "../../components/account/RecoveryPrimitives";
import api from "../../services/api";
const ACTIONS = {
  release_review: {
    label: "Release legacy assignment",
    description:
      "Return your earlier assignment to the regular Admin review queue. Any previous recommendation is cleared, and a regular Admin must recommend approval before you can approve.",
  },
  claim: { label: "Claim for review" },
  request_info: { label: "Request information" },
  recommend: {
    label: "Recommend approval",
    description:
      "Record your recommendation after verifying the evidence. The Super Admin must independently approve.",
  },
  approve: {
    label: "Approve recovery",
    description:
      "This queues the old-email security warning and starts the hold after provider acceptance. It does not immediately change the email.",
  },
  reject: {
    label: "Reject recovery",
    description: "Close this recovery request without changing the customer’s account.",
  },
};
const STEP_UP = ["recommend", "approve", "reject"];
const CONFIRM_ACTIONS = [...STEP_UP, "release_review"];
const NO_NOTE_ACTIONS = ["claim", "release_review"];
export default function AdminAccountRecoveryDetailPage() {
  // * Recovery request ID and query cache.
  const { id } = useParams();
  const client = useQueryClient();
  // * Recovery action draft, scoped verification grant and confirmation state.
  const [action, setAction] = useState(""),
    [note, setNote] = useState(""),
    [grant, setGrant] = useState(""),
    [verifyKey, setVerifyKey] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [confirmOpen, setConfirmOpen] = useState(false);
  // * Query.
  const query = useQuery({
    queryKey: ["admin", "account-recovery", "detail", id],
    queryFn: async () =>
      (await api.get(`/recovery/admin/${id}`, { skipGlobalErrorToast: true })).data.data,
    retry: false,
  });
  // * Recovery record and server-authorized actions.
  const record = query.data?.record;
  const available = query.data?.allowedActions ?? [];
  // ---

  // ? Select action.
  const selectAction = (value) => {
    setAction(value);
    setNote("");
    setGrant("");
    setVerifyKey((k) => k + 1);
    setError("");
  };
  // ? Submit the selected recovery action using its required verification grant.
  const perform = async () => {
    setConfirmOpen(false);
    if (STEP_UP.includes(action) && !grant) {
      setError("Verify your identity first.");
      return;
    }
    if (!available.includes(action)) {
      setError("This action is no longer available. Refresh the request.");
      return;
    }
    setBusy(true);
    setError("");
    const payload = { action, note, grant };
    setGrant("");
    setVerifyKey((k) => k + 1);
    try {
      await api.post(`/recovery/admin/${id}/action`, payload, { skipGlobalErrorToast: true });
      selectAction("");
      await client.invalidateQueries({ queryKey: ["admin", "account-recovery"] });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-5">
      {/* Recovery navigation and refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/admin/account-recovery" className="btn-outline">
          <ChevronLeft className="h-4 w-4" /> Recovery requests
        </Link>
        <button
          type="button"
          className="btn-outline"
          disabled={query.isFetching}
          onClick={() => query.refetch()}
        >
          <RefreshCw className={`h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>
      {query.isPending ? (
        <RecoveryLoading />
      ) : query.isError ? (
        <RecoveryError message={errorMessage(query.error)} />
      ) : (
        record && (
          <>
            {/* Request status */}
            <header className="admin-panel p-4 sm:p-6">
              <p className="text-xs font-bold uppercase tracking-widest text-primary">
                Account security
              </p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <h1 className="break-all font-heading text-2xl font-bold">{record.reference}</h1>
                <RecoveryStatus status={record.status} />
              </div>
              <p className="mt-2 text-sm text-text-secondary">
                Submitted {recoveryDate(record.createdAt)} · Expires{" "}
                {recoveryDate(record.expiresAt)}
              </p>
            </header>
            {/* Account and evidence details */}
            <div className="grid gap-4 xl:grid-cols-2">
              {/* Customer identity */}
              <section className="admin-panel p-4 sm:p-6">
                <h2 className="mb-4 flex items-center gap-2 font-heading text-lg font-bold">
                  <UserRound className="h-5 w-5 text-primary" /> Submitted details
                </h2>
                <dl className="space-y-3 text-sm">
                  <div>
                    <dt className="text-text-secondary">Claimed name</dt>
                    <dd className="font-semibold wrap-break-word">{record.name}</dd>
                  </div>
                  <div>
                    <dt className="text-text-secondary">Previous email</dt>
                    <dd className="font-semibold break-all">{record.oldEmail}</dd>
                  </div>
                  <div>
                    <dt className="text-text-secondary">Verified new email</dt>
                    <dd className="font-semibold break-all">{record.newEmail}</dd>
                  </div>
                  <div>
                    <dt className="text-text-secondary">Reason</dt>
                    <dd className="whitespace-pre-wrap wrap-break-word">{record.reason}</dd>
                  </div>
                </dl>
              </section>
              {/* Verification information */}
              <section className="admin-panel p-4 sm:p-6">
                <h2 className="mb-4 flex items-center gap-2 font-heading text-lg font-bold">
                  <ShieldCheck className="h-5 w-5 text-primary" /> Identity & approvals
                </h2>
                <dl className="space-y-3 text-sm">
                  <div>
                    <dt className="text-text-secondary">New inbox</dt>
                    <dd className="font-semibold text-success">
                      Verified {recoveryDate(record.verifiedAt)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-text-secondary">Existing credential</dt>
                    <dd
                      className={`font-semibold ${record.proofMethod ? "text-success" : "text-primary"}`}
                    >
                      {record.proofMethod
                        ? `${record.proofMethod} proof · ${recoveryDate(record.proofAt)}`
                        : "Not proven - cannot recommend approval"}
                    </dd>
                  </div>
                  {record.user && (
                    <Link
                      className="font-semibold text-primary underline"
                      to={`/admin/users/${record.user}`}
                    >
                      View linked customer
                    </Link>
                  )}
                  <div>
                    <dt className="text-text-secondary">Reviewer</dt>
                    <dd>{record.reviewer || "Unassigned"}</dd>
                  </div>
                  <div>
                    <dt className="text-text-secondary">Independent approver</dt>
                    <dd>{record.approver || "Not assigned"}</dd>
                  </div>
                  {record.reviewNote && (
                    <div>
                      <dt className="text-text-secondary">Review note</dt>
                      <dd className="whitespace-pre-wrap wrap-break-word">{record.reviewNote}</dd>
                    </div>
                  )}
                  {record.approvalNote && (
                    <div>
                      <dt className="text-text-secondary">Decision note</dt>
                      <dd className="whitespace-pre-wrap wrap-break-word">{record.approvalNote}</dd>
                    </div>
                  )}
                  {record.status === "security_hold" && (
                    <div className="flex items-center gap-2 rounded-lg bg-accent-soft p-3">
                      <Clock className="h-4 w-4 text-primary" /> Earliest completion:{" "}
                      {recoveryDate(record.holdUntil)}
                    </div>
                  )}
                </dl>
              </section>
            </div>
            {/* Customer conversation */}
            <section className="admin-panel p-4 sm:p-6">
              <h2 className="mb-3 font-heading text-lg font-bold">Customer conversation</h2>
              <p className="mb-4 text-xs text-text-secondary">
                Never ask for passwords, PINs, card numbers, OTPs or personal identity documents.
                Messages cannot substitute for existing credential proof.
              </p>
              {!record.messages?.length ? (
                <p className="text-sm text-text-secondary">No messages yet.</p>
              ) : (
                <div className="space-y-3">
                  {record.messages.map((item, index) => (
                    <div key={`${item.at}-${index}`} className="rounded-xl bg-background-soft p-3">
                      <p className="text-xs font-bold text-primary">
                        {item.from} · {recoveryDate(item.at)}
                      </p>
                      <p className="mt-1 whitespace-pre-wrap wrap-break-word text-sm">
                        {item.text}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
            {/* Review actions */}
            <section className="admin-panel p-4 sm:p-6">
              <h2 className="mb-2 font-heading text-lg font-bold">Review actions</h2>
              <p className="mb-4 text-sm text-text-secondary">
                The Super Admin must independently approve. Recommendation, approval and rejection
                require your Nriju password or recent linked Google authentication, followed by your
                staff authenticator code.
              </p>
              <RecoveryError message={error} />
              {available.length ? (
                <div className="flex flex-wrap gap-2">
                  {available.map((value) => (
                    <button
                      key={value}
                      type="button"
                      disabled={busy}
                      className={`${value === "reject" ? "btn-danger" : action === value ? "btn-primary" : "btn-outline"}`}
                      onClick={() => selectAction(value)}
                    >
                      {ACTIONS[value].label}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-text-secondary">
                  No actions are currently available for your role or this request.
                </p>
              )}
              {action && available.includes(action) && (
                <form
                  className="mt-5 space-y-4 border-t border-border-soft pt-5"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (STEP_UP.includes(action) && !grant) return;
                    if (CONFIRM_ACTIONS.includes(action)) setConfirmOpen(true);
                    else perform();
                  }}
                >
                  <h3 className="font-semibold">{ACTIONS[action].label}</h3>
                  {!NO_NOTE_ACTIONS.includes(action) && (
                    <RecoveryField
                      label={
                        action === "request_info" ? "Message to customer" : "Decision rationale"
                      }
                      required
                    >
                      <textarea
                        required
                        minLength={10}
                        maxLength={1000}
                        rows={3}
                        className="admin-field"
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                        disabled={busy}
                      />
                    </RecoveryField>
                  )}
                  {STEP_UP.includes(action) && (
                    <StaffIdentityVerification
                      key={`${id}:${action}:${verifyKey}`}
                      purpose={`recovery:${action}`}
                      resource={id}
                      onVerified={setGrant}
                      disabled={busy}
                    />
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={busy || (STEP_UP.includes(action) && !grant)}
                      className={action === "reject" ? "btn-danger" : "btn-primary"}
                    >
                      {busy ? (
                        <>
                          <LoaderCircle className="h-4 w-4 animate-spin" /> Processing…
                        </>
                      ) : (
                        ACTIONS[action].label
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      className="btn-outline"
                      onClick={() => selectAction("")}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </section>
            {/* Security audit trail */}
            <section className="admin-panel p-4 sm:p-6">
              <h2 className="mb-4 font-heading text-lg font-bold">Security audit trail</h2>
              <ol className="space-y-3">
                {query.data.audit.map((event) => (
                  <li key={event._id} className="border-l-2 border-primary/25 pl-4">
                    <p className="text-sm font-semibold capitalize">
                      {event.action.replaceAll("_", " ")}
                    </p>
                    <p className="text-xs text-text-secondary">
                      {event.actor?.name || "System / customer link"} ·{" "}
                      {recoveryDate(event.createdAt)}
                    </p>
                    <p className="text-xs text-text-secondary">
                      {event.fromStatus || "Created"} → {event.toStatus}
                    </p>
                  </li>
                ))}
              </ol>
            </section>
          </>
        )
      )}
      {/* Action confirmation */}
      <ConfirmModal
        open={confirmOpen}
        adminStyle
        title={ACTIONS[action]?.label || "Confirm action"}
        description={ACTIONS[action]?.description || "Confirm this security action."}
        confirmLabel={ACTIONS[action]?.label || "Confirm"}
        variant={action === "reject" ? "destructive" : "primary"}
        onCancel={() => {
          setConfirmOpen(false);
          setGrant("");
          setVerifyKey((k) => k + 1);
        }}
        onConfirm={perform}
      />
    </div>
  );
}
