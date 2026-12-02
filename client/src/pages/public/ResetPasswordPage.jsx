import { useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  Lock,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { useAppDispatch } from "../../store/store";
import { clearAuth } from "../../slices/authSlice";
import useEmailLinkToken from "../../hooks/useEmailLinkToken";
import SecurityLinkCard from "../../components/ui/SecurityLinkCard";
import api from "../../services/api";

const MIN_LENGTH = 15;
const MAX_PASSWORD_BYTES = 72;

function PasswordField({
  id,
  label,
  value,
  onChange,
  placeholder,
  invalid,
  describedBy,
  disabled,
}) {
  // * Visible state.
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-semibold text-text">
        {label}
      </label>
      <div className="relative">
        <Lock
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary"
        />
        <input
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          autoComplete="new-password"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          required
          disabled={disabled}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className={`account-field min-h-12 pl-10 pr-12 ${invalid ? "border-error-border focus:border-error" : ""}`}
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => setVisible((previous) => !previous)}
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          aria-pressed={visible}
          className="btn-ghost absolute right-1 top-1/2 min-h-9 -translate-y-1/2 px-2.5 py-1.5"
        >
          {visible ? (
            <EyeOff aria-hidden="true" className="h-4 w-4" />
          ) : (
            <Eye aria-hidden="true" className="h-4 w-4" />
          )}
        </button>
      </div>
    </div>
  );
}

function Requirement({ met, children }) {
  // * Contextual icon.
  const Icon = met ? CheckCircle2 : Circle;
  return (
    <li
      className={`flex items-center gap-2 text-sm ${met ? "text-success" : "text-text-secondary"}`}
    >
      <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
      <span className="sr-only">{met ? "Met: " : "Not yet met: "}</span>
      {children}
    </li>
  );
}

export default function ResetPasswordPage() {
  // * Redux dispatch, Private email-link token.
  const dispatch = useAppDispatch();
  const token = useEmailLinkToken();
  // * Password reset draft, link status and request feedback.
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(false);
  // * Reset link validity, password requirements and submission eligibility.
  const hasLink = /^[a-f0-9]{64}$/.test(token) && !expired;
  const longEnough = newPassword.length >= MIN_LENGTH;
  const tooLong = new TextEncoder().encode(newPassword).length > MAX_PASSWORD_BYTES;
  const matches = Boolean(confirmPassword) && newPassword === confirmPassword;
  const ready = hasLink && longEnough && !tooLong && matches;

  // ---

  // ? Validate and submit the form.
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!ready || loading) return;
    setError("");
    setLoading(true);
    try {
      await api.post(
        "/auth/reset-password",
        { token, newPassword },
        { skipGlobalErrorToast: true },
      );
      setNewPassword("");
      setConfirmPassword("");
      dispatch(clearAuth());
      setDone(true);
    } catch (err) {
      const message = err.response?.data?.message;
      if (
        err.response?.status === 400 &&
        /invalid|expired|already used/i.test(message || "") &&
        /link/i.test(message || "")
      ) {
        setExpired(true);
        setNewPassword("");
        setConfirmPassword("");
      } else if (err.response?.status === 429) {
        setError("Too many attempts. Please wait a moment before trying again.");
      } else {
        setError(message || "We couldn't save your password. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <SecurityLinkCard
      icon={done ? CheckCircle2 : KeyRound}
      title={
        done ? "Password updated" : hasLink ? "Set a new password" : "Request a new password link"
      }
      description={
        done
          ? "Your new password is ready. Sign in again to continue to Nriju."
          : hasLink
            ? "Choose a secure password to protect your account."
            : "This password link is missing, expired or no longer available."
      }
    >
      {done ? (
        <div className="space-y-5" role="status">
          {/* Reset completion guidance */}
          <div className="flex items-start gap-3 rounded-card border border-border-soft bg-background-soft p-4">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden="true" />
            <div>
              <p className="font-semibold text-text">Password successfully changed</p>
              <p className="mt-1 text-sm leading-6 text-text-secondary">
                For your protection, existing sign-in sessions are no longer valid.
              </p>
            </div>
          </div>
          <Link to="/login" className="btn-primary w-full">
            Sign in <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
      ) : !hasLink ? (
        <div className="space-y-4">
          {/* Invalid or expired link */}
          <div
            role="alert"
            className="flex items-start gap-3 rounded-card border border-error-border bg-error-soft p-4 text-error"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">This link cannot be used</p>
              <p className="mt-1 text-sm leading-6">
                Password links expire after 30 minutes and can only be used once. Request a fresh
                link to continue.
              </p>
            </div>
          </div>
          <Link to="/forgot-password" className="btn-primary w-full">
            <Mail className="h-4 w-4" /> Request a new link
          </Link>
          <Link to="/login" className="btn-outline w-full">
            <ChevronLeft className="h-4 w-4" /> Back to sign in
          </Link>
        </div>
      ) : (
        <>
          {/* New password form */}
          <form onSubmit={handleSubmit} className="space-y-5" aria-busy={loading}>
            {error && (
              <div
                role="alert"
                className="flex items-start gap-3 rounded-card border border-error-border bg-error-soft p-4 text-sm text-error"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">Password could not be saved</p>
                  <p className="mt-1 leading-6">{error}</p>
                </div>
              </div>
            )}
            <PasswordField
              id="new-password"
              label="New password"
              value={newPassword}
              onChange={setNewPassword}
              placeholder="Enter your new password"
              describedBy="password-guidance"
              invalid={tooLong}
              disabled={loading}
            />
            {/* Password requirements */}
            <div
              id="password-guidance"
              className="rounded-card border border-border-soft bg-background-soft p-4"
            >
              <p className="mb-2 text-sm font-semibold text-text">Create a strong password</p>
              <ul className="space-y-2" aria-live="polite">
                <Requirement met={longEnough}>At least 15 characters</Requirement>
              </ul>
              {tooLong && (
                <p className="mt-2 text-sm font-medium text-error" role="alert">
                  Your password is too long. Try a slightly shorter password.
                </p>
              )}
              <p className="mt-3 text-xs leading-5 text-text-secondary">
                Try a few unrelated words that are easy for you to remember. Avoid passwords you use
                on other websites.
              </p>
            </div>
            {/* Password confirmation */}
            <div>
              <PasswordField
                id="confirm-password"
                label="Confirm new password"
                value={confirmPassword}
                onChange={setConfirmPassword}
                placeholder="Enter your password again"
                describedBy="password-match"
                invalid={Boolean(confirmPassword) && !matches}
                disabled={loading}
              />
              <p
                id="password-match"
                aria-live="polite"
                className={`mt-2 flex items-center gap-1.5 text-xs ${!confirmPassword ? "text-text-secondary" : matches ? "text-success" : "text-error"}`}
              >
                {matches && <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />}
                {!confirmPassword
                  ? "Enter the same password again."
                  : matches
                    ? "Passwords match"
                    : "Passwords do not match."}
              </p>
            </div>
            <button
              type="submit"
              disabled={!ready || loading}
              className="btn-primary min-h-12 w-full"
            >
              {loading ? (
                <>
                  <LoaderCircle
                    aria-hidden="true"
                    className="h-4 w-4 animate-spin motion-reduce:animate-none"
                  />{" "}
                  Saving password…
                </>
              ) : (
                <>
                  Save password <ChevronRight aria-hidden="true" className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
          {/* Security guidance */}
          <div className="mt-6 flex items-start gap-2 border-t border-border-soft pt-5 text-xs leading-5 text-text-secondary">
            <ShieldCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <p>For your security, saving a new password signs you out of all previous sessions.</p>
          </div>
          {/* Return actions */}
          <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-between">
            <Link to="/login" className="btn-ghost">
              <ChevronLeft className="h-4 w-4" /> Back to sign in
            </Link>
            <Link to="/forgot-password" className="btn-ghost">
              Request a new link <ChevronRight className="h-4 w-4" />
            </Link>
          </div>
        </>
      )}
    </SecurityLinkCard>
  );
}
