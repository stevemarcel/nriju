import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, MailCheck, ShieldCheck, LoaderCircle } from "lucide-react";
import SecurityLinkCard from "../../components/ui/SecurityLinkCard";
import {
  RecoveryField,
  RecoveryError,
  errorMessage,
} from "../../components/account/RecoveryPrimitives";
import api from "../../services/api";

const INITIAL_FORM = { oldEmail: "", newEmail: "", name: "", reason: "" };
const FIELDS = [
  {
    name: "oldEmail",
    label: "Previous account email",
    type: "email",
    autoComplete: "email",
    maxLength: 254,
  },
  {
    name: "newEmail",
    label: "New email you can access",
    type: "email",
    autoComplete: "off",
    maxLength: 254,
  },
  {
    name: "name",
    label: "Your registered name",
    type: "text",
    autoComplete: "name",
    maxLength: 120,
  },
];
export default function AccountRecoveryPage() {
  // * Recovery request draft and submission status.
  const [form, setForm] = useState(INITIAL_FORM);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  // ---

  // ? Submit form.
  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await api.post("/recovery", form, { skipGlobalErrorToast: true });
      setSent(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <SecurityLinkCard
      title="Recover your account"
      description="Lost access to your registered email? Request secure assistance to restore access to your Nriju account."
    >
      {sent ? (
        <div className="space-y-4">
          {/* Request confirmation */}
          <div
            role="status"
            className="rounded-xl border border-success/20 bg-success-soft p-5 text-success"
          >
            <MailCheck className="mb-3 h-9 w-9" />
            <h2 className="font-heading text-xl font-bold">Check your new inbox</h2>
            <p className="mt-2 text-sm leading-6">
              If your request can be processed, a verification and tracking link will arrive at{" "}
              {form.newEmail}. Open it promptly and keep it private. Check spam too.
            </p>
          </div>
          <Link to="/login" className="btn-outline w-full">
            Return to sign in <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-5">
          {/* Recovery security guidance */}
          <div className="rounded-xl border border-primary/15 bg-accent-soft p-4 text-sm leading-6 text-text-secondary">
            <ShieldCheck className="mb-2 h-5 w-5 text-primary" />
            You must verify the new email and prove control of an existing Nriju password or linked
            Google account. Support cannot recover an account using order details alone.
          </div>
          <RecoveryError message={error} />
          {FIELDS.map((field) => (
            <RecoveryField key={field.name} label={field.label} required>
              <input
                type={field.type}
                autoComplete={field.autoComplete}
                maxLength={field.maxLength}
                required
                value={form[field.name]}
                disabled={busy}
                onChange={(event) =>
                  setForm((current) => ({ ...current, [field.name]: event.target.value }))
                }
                className="account-field min-h-12"
              />
            </RecoveryField>
          ))}
          {/* Recovery explanation */}
          <RecoveryField label="Tell us what happened" required>
            <textarea
              value={form.reason}
              onChange={(event) =>
                setForm((current) => ({ ...current, reason: event.target.value }))
              }
              required
              minLength={10}
              maxLength={1000}
              rows={4}
              disabled={busy}
              placeholder="Explain why you lost access to your previous email."
              className="account-field min-h-12"
            />
          </RecoveryField>
          <p className="text-xs leading-5 text-text-secondary">
            Never include passwords, card details, OTPs or government identification in this form.
            Submitting does not change your account.
          </p>
          <button className="btn-primary w-full" disabled={busy} type="submit">
            {busy ? (
              <>
                <LoaderCircle className="h-4 w-4 animate-spin" /> Submitting…
              </>
            ) : (
              <>
                Submit recovery request <ChevronRight className="h-4 w-4" />
              </>
            )}
          </button>
          <Link to="/forgot-password" className="btn-outline w-full">
            I still have access to my email
          </Link>
        </form>
      )}
    </SecurityLinkCard>
  );
}
