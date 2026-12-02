import { useState } from "react";
import { Link } from "react-router-dom";
import { Lock, Mail, ShieldCheck, CheckCircle2, LoaderCircle, ChevronRight } from "lucide-react";
import { useAppSelector } from "../../store/store";
import api from "../../services/api";
import AccountShell, {
  AccountPageHeader,
  AccountSection,
} from "../../components/account/AccountShell";

const ChangePasswordPage = () => {
  // * Signed-in account.
  const user = useAppSelector((s) => s.auth.user);
  // * Password reset request status and feedback.
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  // ---

  // ? Send link.
  const sendLink = async () => {
    if (sending || sent || !user?.email) return;
    setSending(true);
    setError("");
    try {
      await api.post(
        "/auth/forgot-password",
        { email: user.email },
        { skipGlobalErrorToast: true },
      );
      setSent(true);
    } catch (err) {
      setError(err.response?.data?.message || "Could not send the link. Please try again.");
    } finally {
      setSending(false);
    }
  };
  return (
    <AccountShell>
      {/* Security heading */}
      <AccountPageHeader
        icon={Lock}
        title="Password & security"
        description="Manage access to your Nriju account, regardless of how you originally signed up."
      />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_16rem]">
        {/* Password reset request */}
        <AccountSection
          icon={Mail}
          title="Set or change your password"
          description="Verify your email before creating or replacing a password."
        >
          <div className="rounded-xl border border-border-soft bg-background-soft p-4">
            <p className="text-xs font-semibold text-text-secondary">Verification email</p>
            <p className="mt-1 break-all font-semibold text-text">{user?.email}</p>
          </div>
          <p className="my-4 text-sm leading-6 text-text-secondary">
            We'll send a single-use link to your account email. You can use it to create a Nriju
            password or replace an existing one. Your Google sign-in will continue to work.
          </p>
          {error && (
            <p role="alert" className="mb-4 rounded-xl bg-error-soft p-3 text-sm text-destructive">
              {error}
            </p>
          )}
          {sent ? (
            <div
              role="status"
              className="rounded-xl border border-success/20 bg-success-soft p-4 text-sm text-success"
            >
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-5 w-5" /> Check your inbox
              </div>
              <p className="mt-2">
                If your account can receive a reset link, it will arrive shortly. The link expires
                after 30 minutes. Check spam or request another link later from the password
                recovery page.
              </p>
              <Link to="/forgot-password" className="mt-3 inline-block font-semibold underline">
                Request another link
              </Link>
            </div>
          ) : (
            <button
              type="button"
              disabled={sending || !user?.email}
              onClick={sendLink}
              className="btn-primary w-full"
            >
              {sending ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <Mail className="h-4 w-4" />
              )}
              {sending ? "Sending…" : "Send secure link"}
            </button>
          )}
        </AccountSection>
        {/* Security guidance */}
        <AccountSection icon={ShieldCheck} title="Stay secure">
          <p className="text-sm leading-6 text-text-secondary">
            Use a long, unique password. Never share a verification link or password with anyone,
            including support staff.
          </p>
          <Link to="/account/email-change" className="btn-outline mt-5 w-full">
            Change email <ChevronRight className="h-4 w-4" />
          </Link>
          <Link to="/help" className="btn-outline mt-5 w-full">
            Get help <ChevronRight className="h-4 w-4" />
          </Link>
        </AccountSection>
      </div>
    </AccountShell>
  );
};
export default ChangePasswordPage;
