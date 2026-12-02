import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, CheckCircle, ChevronLeft, ChevronRight, Mail } from "lucide-react";
import AuthPageShell from "../../components/public/AuthPageShell";
import api from "../../services/api";

const AUTH_IMAGE = "/assets/contact/contact-hero.webp";

export default function ForgotPasswordPage() {
  // * Declarations
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  // ? Password reset requests stay intentionally generic for privacy.
  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      await api.post("/auth/forgot-password", { email });
      setSent(true);
    } catch (err) {
      setError(err.response?.data?.message || "Request failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthPageShell
      eyebrow="Password reset"
      title="Regain access without the stress"
      description="Request a secure password reset link. If you no longer control the original inbox, switch to the dedicated recovery flow instead."
      image={AUTH_IMAGE}
      helper={
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-primary">
            Need help signing in?
          </p>
          <h2 className="mt-2 font-heading text-2xl font-bold text-text">Reset your password</h2>
          <p className="mt-2 text-sm leading-6 text-text-secondary">
            Enter the email address on your account. If it exists, we&apos;ll send a reset link.
          </p>
        </div>
      }
      footer={
        <div className="flex flex-col gap-3 text-sm text-text-secondary sm:flex-row sm:items-center sm:justify-between">
          <Link
            to="/login"
            className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
          >
            <ChevronLeft className="h-4 w-4" /> Back to login
          </Link>
          <Link to="/account-recovery" className="font-semibold text-primary hover:underline">
            No access to your email?
          </Link>
        </div>
      }
    >
      {sent ? (
        <div className="space-y-5 rounded-card border border-success/20 bg-success-soft p-6 text-center text-success">
          <CheckCircle className="mx-auto h-14 w-14" />
          {/* Reset request confirmation */}
          <div>
            <h3 className="font-heading text-xl font-bold text-text">Check your email</h3>
            <p className="mt-2 text-sm leading-6 text-text-secondary">
              If <strong>{email}</strong> is registered, you&apos;ll receive a password reset link
              shortly.
            </p>
          </div>
          <Link to="/login" className="btn-outline w-full sm:w-auto">
            Return to sign in <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <>
          {error ? (
            <div className="mb-5 flex items-start gap-3 rounded-xl border border-error-border bg-error-soft p-4 text-sm text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{error}</p>
            </div>
          ) : null}

          {/* Password reset form */}
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="email" className="mb-2 block text-sm font-semibold text-text">
                Email address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  autoComplete="email"
                  className="account-field min-h-12 pl-10"
                  placeholder="you@example.com"
                />
              </div>
            </div>

            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? "Sending reset link…" : "Send reset link"}
              {!loading ? <ChevronRight className="h-4 w-4" /> : null}
            </button>
          </form>

          {/* Recovery guidance */}
          <div className="mt-5 rounded-xl border border-primary/10 bg-accent-soft p-4 text-sm leading-6 text-text-secondary">
            For your safety, the response stays the same whether the email exists or not.
          </div>
        </>
      )}
    </AuthPageShell>
  );
}
