import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, RefreshCw, LoaderCircle, MessageCircle } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import SecurityLinkCard from "../../components/ui/SecurityLinkCard";
import { ConfirmModal } from "../../components/ui/ConfirmModal";
import {
  RecoveryField,
  RecoveryStatus,
  RecoveryTimeline,
  RecoveryLoading,
  RecoveryError,
  recoveryDate,
  errorMessage,
  REVIEW_STATES,
  CLOSED_STATES,
} from "../../components/account/RecoveryPrimitives";
import api from "../../services/api";

const OAUTH_STORAGE_KEY = "nriju:recovery:oauth-return";
const readToken = () => {
  // * Fragment.
  const fragment = new URLSearchParams(window.location.hash.slice(1)).get("token");
  if (fragment) return fragment;
  if (new URLSearchParams(window.location.search).has("google")) {
    try {
      return sessionStorage.getItem(OAUTH_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  }
  return "";
};
export default function AccountRecoveryStatusPage() {
  // * Recovery credentials, proof input, request feedback and cancellation state.
  const [token] = useState(readToken);
  const [googleResult] = useState(() => new URLSearchParams(window.location.search).get("google"));
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);
  // ! Remove private tracking parameters from the visible URL.
  useEffect(() => {
    const url = new URL(window.location.href);
    url.hash = "";
    url.searchParams.delete("google");
    window.history.replaceState(window.history.state, "", url.pathname + url.search);
    try {
      sessionStorage.removeItem(OAUTH_STORAGE_KEY);
    } catch {
      /* tracking works without storage */
    }
  }, []);
  // * Current request query.
  const query = useQuery({
    queryKey: ["recovery-status", token],
    enabled: Boolean(token),
    queryFn: async () =>
      (await api.post("/recovery/status", { token }, { skipGlobalErrorToast: true })).data.data,
    retry: false,
    gcTime: 0,
    staleTime: 10_000,
  });
  // * Recovery status record.
  const record = query.data;
  // * Review-stage eligibility.
  const reviewing = record?.verified && REVIEW_STATES.includes(record.status);
  // ---

  // ? Submit recovery action.
  const action = async (path, data = {}) => {
    setBusy(path);
    setError("");
    try {
      await api.post(`/recovery/${path}`, { token, ...data }, { skipGlobalErrorToast: true });
      await query.refetch();
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    } finally {
      setBusy("");
    }
  };
  // ? Start Google identity verification for the recovery request.
  const proveGoogle = async () => {
    setBusy("google");
    setError("");
    try {
      sessionStorage.setItem(OAUTH_STORAGE_KEY, token);
      await api.post("/recovery/google/prepare", { token }, { skipGlobalErrorToast: true });
      window.location.assign("/api/v1/recovery/google");
    } catch (err) {
      try {
        sessionStorage.removeItem(OAUTH_STORAGE_KEY);
      } catch {
        /* unavailable */
      }
      setError(errorMessage(err));
      setBusy("");
    }
  };
  return (
    <SecurityLinkCard
      title="Recovery status"
      description="Track your request, verify your identity and respond to support securely."
    >
      {!token ? (
        <div className="space-y-4">
          <RecoveryError message="Open the private tracking link from your new email inbox to continue." />
          <Link to="/account-recovery" className="btn-outline w-full">
            Start a new request
          </Link>
        </div>
      ) : query.isPending ? (
        <RecoveryLoading />
      ) : query.isError && !record ? (
        <div className="space-y-4">
          <RecoveryError message={errorMessage(query.error)} />
          <button type="button" className="btn-outline w-full" onClick={() => query.refetch()}>
            Try again
          </button>
          <Link to="/account-recovery" className="btn-outline w-full">
            Start a new request
          </Link>
        </div>
      ) : (
        record && (
          <div className="space-y-5">
            {/* Request summary and refresh */}
            <div className="rounded-xl border border-border-soft bg-background-soft p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-text-secondary">
                    Recovery reference
                  </p>
                  <p className="mt-1 break-all font-heading text-lg font-bold">
                    {record.reference}
                  </p>
                </div>
                <RecoveryStatus status={record.status} />
              </div>
              <p className="mt-3 break-all text-sm text-text-secondary">
                New email: {record.newEmail}
              </p>
              <button
                type="button"
                disabled={query.isFetching || !!busy}
                className="btn-outline mt-3 w-full"
                onClick={() => query.refetch()}
              >
                <RefreshCw className={`h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} />{" "}
                {query.isFetching ? "Refreshing…" : "Refresh status"}
              </button>
            </div>
            {/* Request feedback */}
            <RecoveryError message={error || (query.isError ? errorMessage(query.error) : "")} />
            {googleResult === "failed" && !record.proofMethod && (
              <RecoveryError message="Google identity could not be confirmed. Use the already-linked account or try your existing password." />
            )}
            {/* Recovery progress */}
            <section className="rounded-xl border border-border-soft p-4">
              <h2 className="mb-4 font-heading text-lg font-bold">Recovery progress</h2>
              <RecoveryTimeline record={record} />
            </section>
            {!record.verified && !CLOSED_STATES.includes(record.status) && (
              <button
                type="button"
                className="btn-primary w-full"
                disabled={!!busy}
                onClick={() => action("verify")}
              >
                {busy ? "Confirming…" : "Verify my new email"}
                <ChevronRight className="h-4 w-4" />
              </button>
            )}
            {reviewing && !record.proofMethod && (
              <section className="space-y-4 rounded-xl border border-primary/20 bg-accent-soft/30 p-4">
                <h2 className="font-heading text-lg font-bold">Prove your existing identity</h2>
                <p className="text-sm leading-6 text-text-secondary">
                  Enter your existing Nriju password, or confirm the Google identity already
                  connected to your account. This does not sign you in or change your details.
                </p>
                {/* Password verification */}
                <form
                  className="space-y-3"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const value = password;
                    setPassword("");
                    await action("proof/password", { password: value });
                  }}
                >
                  <RecoveryField label="Existing password" required>
                    <input
                      type="password"
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      className="account-field min-h-12"
                      disabled={!!busy}
                    />
                  </RecoveryField>
                  <button type="submit" disabled={!!busy} className="btn-primary w-full">
                    {busy === "proof/password" ? "Verifying…" : "Verify existing password"}
                  </button>
                </form>
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={proveGoogle}
                  className="btn-outline w-full"
                >
                  {busy === "google" ? "Opening Google…" : "Verify with linked Google account"}
                </button>
                <p className="text-xs text-text-secondary">
                  No existing credential? Support can discuss your options, but cannot override
                  identity proof.
                </p>
              </section>
            )}
            {record.status === "awaiting_notice" && (
              <p className="rounded-xl bg-accent-soft p-4 text-sm leading-6 text-text-secondary">
                Approved. The security hold starts after our email provider accepts the warning to
                your previous address.
              </p>
            )}
            {record.status === "security_hold" && (
              <p className="rounded-xl bg-accent-soft p-4 text-sm leading-6 text-text-secondary">
                The account will remain unchanged until at least{" "}
                <strong>{recoveryDate(record.holdUntil)}</strong>. Recovery may stop if the request
                is disputed or your account changes.
              </p>
            )}
            {record.status === "completed" && (
              <div className="space-y-3 rounded-xl bg-success-soft p-4">
                <p className="text-sm text-success">
                  Recovery completed. Old sessions, passwords and Google sign-in have been revoked.
                  Set a new password using your new verified email.
                </p>
                <Link to="/forgot-password" className="btn-primary w-full">
                  Set a new password <ChevronRight className="h-4 w-4" />
                </Link>
              </div>
            )}
            {CLOSED_STATES.includes(record.status) && record.status !== "completed" && (
              <p className="text-sm text-text-secondary">
                This request cannot complete automatically. Contact support with your reference if
                you need assistance.
              </p>
            )}
            {record.verified && (reviewing || record.messages?.length > 0) && (
              <section className="space-y-3 rounded-xl border border-border-soft p-4">
                <h2 className="flex items-center gap-2 font-heading text-lg font-bold">
                  <MessageCircle className="h-5 w-5 text-primary" /> Support messages
                </h2>
                {record.messages?.map((item, index) => (
                  <div
                    key={`${item.at}-${index}`}
                    className={`rounded-xl p-3 ${item.from === "support" ? "bg-accent-soft" : "bg-background-soft"}`}
                  >
                    <p className="text-xs font-bold text-primary">
                      {item.from === "support" ? "Nriju support" : "You"} · {recoveryDate(item.at)}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap wrap-break-word text-sm text-text">
                      {item.text}
                    </p>
                  </div>
                ))}
                {reviewing && (
                  <form
                    className="space-y-2"
                    onSubmit={async (event) => {
                      event.preventDefault();
                      if (await action("message", { message })) setMessage("");
                    }}
                  >
                    <RecoveryField label="Reply to support">
                      <textarea
                        rows={3}
                        maxLength={1000}
                        value={message}
                        onChange={(event) => setMessage(event.target.value)}
                        className="account-field min-h-12"
                        placeholder="Never include passwords or security codes."
                      />
                    </RecoveryField>
                    <button
                      type="submit"
                      disabled={!message.trim() || !!busy}
                      className="btn-outline w-full"
                    >
                      {busy === "message" ? "Sending…" : "Send message"}
                    </button>
                  </form>
                )}
              </section>
            )}
            {record.verified && !CLOSED_STATES.includes(record.status) && (
              <button
                type="button"
                disabled={!!busy}
                className="btn-danger w-full"
                onClick={() => setCancelOpen(true)}
              >
                Cancel recovery request
              </button>
            )}
            {busy && (
              <p role="status" className="flex items-center gap-2 text-xs text-text-secondary">
                <LoaderCircle className="h-4 w-4 animate-spin" /> Processing request…
              </p>
            )}
            {/* Cancellation confirmation */}
            <ConfirmModal
              open={cancelOpen}
              title="Cancel recovery?"
              description="Your account email will remain unchanged. This recovery request cannot be resumed."
              confirmLabel="Cancel recovery"
              variant="destructive"
              onCancel={() => setCancelOpen(false)}
              onConfirm={() => {
                setCancelOpen(false);
                action("cancel");
              }}
            />
          </div>
        )
      )}
    </SecurityLinkCard>
  );
}
