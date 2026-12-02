import { useState } from "react";
import { MailMinus } from "lucide-react";
import { Link } from "react-router-dom";
import useEmailLinkToken from "../../hooks/useEmailLinkToken";
import api from "../../services/api";

export default function NewsletterUnsubscribePage() {
  // * Read the secret from the email without exposing it in the request URL.
  const token = useEmailLinkToken();
  // * Track confirmation and request feedback.
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  // ? Confirm only after the recipient explicitly chooses to unsubscribe.
  const unsubscribe = async () => {
    setBusy(true);
    setError("");
    try {
      await api.post("/newsletter/unsubscribe", { token }, { skipGlobalErrorToast: true });
      setDone(true);
    } catch (err) {
      setError(err?.response?.data?.message || "Unable to unsubscribe. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-background-soft px-4 py-10 sm:py-16">
      <section className="account-card mx-auto max-w-xl sm:p-8">
        {/* Newsletter confirmation */}
        <MailMinus className="mb-4 h-8 w-8 text-primary" aria-hidden="true" />
        <h1 className="font-heading text-2xl font-bold text-text">
          Unsubscribe from Nriju updates
        </h1>
        <p className="mt-3 text-sm text-text-secondary">
          This only affects newsletter emails. Your order and account security messages will
          continue.
        </p>
        {done ? (
          <p className="mt-5 text-success" role="status">
            Your request is complete. If this link was valid, your subscription has been removed.
          </p>
        ) : (
          <>
            {/* Request feedback */}
            <p className="mt-3 text-sm text-error" role="alert">
              {error || (!token ? "Open the unsubscribe link from your newsletter email." : "")}
            </p>
            <button
              type="button"
              className="btn-primary mt-4 w-full"
              onClick={unsubscribe}
              disabled={!token || busy}
            >
              {busy ? "Unsubscribing…" : "Confirm unsubscribe"}
            </button>
          </>
        )}
        {/* Return to storefront */}
        <Link to="/" className="btn-outline mt-4 w-full">
          Back to shop
        </Link>
      </section>
    </main>
  );
}
