import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { CheckCircle2, MailCheck, Mail, LoaderCircle, ChevronRight, LogOut } from "lucide-react";
import { useAppDispatch, useAppSelector } from "../../store/store";
import { clearAuth } from "../../slices/authSlice";
import useEmailLinkToken from "../../hooks/useEmailLinkToken";
import SecurityLinkCard from "../../components/ui/SecurityLinkCard";
import api from "../../services/api";

export default function VerifyEmailPage() {
  // * Account session, route and private verification token.
  const { user, loading } = useAppSelector((s) => s.auth);
  const dispatch = useAppDispatch();
  const location = useLocation();
  const token = useEmailLinkToken();
  // * Verification request progress and feedback.
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState(
    location.state?.verificationSent === false
      ? "We could not send the first email. Request another link below."
      : "",
  );
  const [error, setError] = useState("");
  // ---

  // ? Submit form.
  const submit = async (confirm) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await api.post(
        confirm ? "/auth/verify-email" : "/auth/resend-verification",
        confirm ? { token } : {},
        { skipGlobalErrorToast: true },
      );
      if (confirm) {
        dispatch(clearAuth());
        setDone(true);
      } else setMessage(response.data.message);
    } catch (err) {
      setError(err.response?.data?.message || "Could not complete verification. Try again.");
    } finally {
      setBusy(false);
    }
  };
  // ? Sign out.
  const signOut = async () => {
    setBusy(true);
    setError("");
    try {
      await api.post("/auth/logout");
      dispatch(clearAuth());
    } catch {
      setError("Could not sign out. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <SecurityLinkCard
      icon={MailCheck}
      title={done ? "Email verified" : "Verify your email"}
      description={
        done
          ? "Your email is confirmed. Sign in again to activate your account."
          : "Confirm ownership of your email to unlock your Nriju account."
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
      {message && (
        <p
          role="status"
          className="mb-4 rounded-card border border-primary/15 bg-accent-soft p-4 text-sm text-text"
        >
          {message}
        </p>
      )}
      {loading ? (
        <div role="status" className="flex items-center gap-3 text-primary">
          <LoaderCircle className="h-5 w-5 animate-spin" /> Checking your account…
        </div>
      ) : done || user?.isVerified ? (
        <div className="space-y-4">
          <CheckCircle2 className="h-10 w-10 text-success" />
          <Link to={done ? "/login" : "/account"} className="btn-primary w-full">
            {done ? "Sign in" : "Go to account"}
            <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
      ) : !user ? (
        <div className="space-y-4">
          <p className="text-sm leading-6 text-text-secondary">
            Sign in with the account you registered, then reopen the verification email. This
            prevents someone else from activating an account you did not create.
          </p>
          <Link to="/login" className="btn-primary w-full">
            Sign in <ChevronRight className="h-4 w-4" />
          </Link>
          <Link to="/forgot-password" className="btn-outline w-full">
            Recover your password
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Verification instructions and email details */}
          <div className="rounded-xl border border-border-soft bg-background-soft p-4">
            <p className="text-xs font-semibold text-text-secondary">Signed in as</p>
            <p className="mt-1 break-all font-semibold text-text">{user.email}</p>
          </div>
          <p className="text-sm leading-6 text-text-secondary">
            {token
              ? "Confirm only if you created this account. You will need to sign in again afterwards."
              : "Open the link in your inbox within 12 hours. Check spam or request a fresh email if necessary."}
          </p>
          {token && (
            <button
              type="button"
              disabled={busy}
              onClick={() => submit(true)}
              className="btn-primary w-full"
            >
              {busy ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <MailCheck className="h-4 w-4" />
              )}{" "}
              Verify email
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => submit(false)}
            className={`${token ? "btn-outline" : "btn-primary"} w-full`}
          >
            {busy && !token ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <Mail className="h-4 w-4" />
            )}{" "}
            Resend verification email
          </button>
          <button type="button" disabled={busy} onClick={signOut} className="btn-outline w-full">
            <LogOut className="h-4 w-4" /> Use a different account
          </button>
        </div>
      )}
      <Link
        to="/account-recovery"
        className="mt-5 block text-center text-sm font-semibold text-primary hover:underline"
      >
        Lost access to your email? Recover your account
      </Link>
    </SecurityLinkCard>
  );
}
