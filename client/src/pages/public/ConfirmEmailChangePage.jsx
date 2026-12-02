import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Clock, LoaderCircle, MailCheck, ChevronRight } from "lucide-react";
import { useAppDispatch } from "../../store/store";
import { fetchMe } from "../../slices/authSlice";
import useEmailLinkToken from "../../hooks/useEmailLinkToken";
import SecurityLinkCard from "../../components/ui/SecurityLinkCard";
import api from "../../services/api";

export default function ConfirmEmailChangePage() {
  // * Private email-link token, Redux dispatch.
  const token = useEmailLinkToken();
  const dispatch = useAppDispatch();
  // * Email confirmation progress, details and feedback.
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [details, setDetails] = useState(null);
  const [error, setError] = useState("");
  // ---

  // ? Confirm email change.
  const confirm = async () => {
    setBusy(true);
    setError("");
    try {
      if (!details) {
        const { data } = await api.post(
          "/auth/email-change/details",
          { token },
          { skipGlobalErrorToast: true },
        );
        setDetails(data.data);
        return;
      }
      const { data } = await api.post(
        "/auth/email-change/confirm",
        { token },
        { skipGlobalErrorToast: true },
      );
      setResult(data.data.completed ? "completed" : "waiting");
      if (data.data.completed) dispatch(fetchMe());
    } catch (err) {
      setError(err.response?.data?.message || "Could not confirm the email change. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <SecurityLinkCard
      icon={MailCheck}
      title={
        result === "completed"
          ? "Email address changed"
          : result === "waiting"
            ? "Confirmation received"
            : "Confirm email change"
      }
      description={
        result === "completed"
          ? "Both email addresses have been verified. Previous sessions and recovery links are now invalid."
          : result === "waiting"
            ? "The other email address must also confirm before any account details change."
            : "Approve this request only if you personally requested the change described in your email."
      }
    >
      {error && (
        <p
          role="alert"
          className="mb-4 rounded-card border border-error-border bg-error-soft p-4 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {result ? (
        <div className="space-y-4">
          {/* Email confirmation feedback */}
          <div className="flex items-center gap-2 rounded-xl bg-accent-soft p-4 text-sm font-semibold text-text">
            {result === "completed" ? (
              <CheckCircle2 className="h-5 w-5 text-success" />
            ) : (
              <Clock className="h-5 w-5 text-primary" />
            )}
            {result === "completed" ? "Your account is updated" : "Waiting for the other inbox"}
          </div>
          <Link
            to={result === "completed" ? "/login" : "/account/email-change"}
            className="btn-primary w-full"
          >
            {result === "completed" ? "Sign in again" : "View request"}
            <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="rounded-xl border border-border-soft bg-background-soft p-4 text-sm leading-6 text-text-secondary">
            If you did not request this, do not approve. Visit Nriju directly, secure your account
            and contact support.
          </p>
          {details && (
            <div className="space-y-3 rounded-xl border border-border-soft bg-background-soft p-4 text-sm">
              {/* Current email */}
              <div>
                <p className="text-xs font-semibold text-text-secondary">Current email</p>
                <p className="break-all font-semibold text-text">{details.oldEmail}</p>
              </div>
              {/* New email */}
              <div>
                <p className="text-xs font-semibold text-text-secondary">New email</p>
                <p className="break-all font-semibold text-text">{details.newEmail}</p>
              </div>
              <p className="text-xs text-text-secondary">
                {details.side === "old"
                  ? "You are approving from the current inbox."
                  : "You are confirming the new inbox."}
              </p>
            </div>
          )}
          {!token ? (
            <p role="alert" className="text-sm text-destructive">
              This link is missing its token. Reopen the original email.
            </p>
          ) : (
            <button type="button" disabled={busy} onClick={confirm} className="btn-primary w-full">
              {busy ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <MailCheck className="h-4 w-4" />
              )}{" "}
              {details ? "Approve email change" : "Review request"}
            </button>
          )}
          <Link to="/help" className="btn-outline w-full">
            I did not request this
          </Link>
        </div>
      )}
    </SecurityLinkCard>
  );
}
