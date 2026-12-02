import { useState } from "react";
import { Link } from "react-router-dom";
import { ShieldAlert, CheckCircle2, LoaderCircle } from "lucide-react";
import SecurityLinkCard from "../../components/ui/SecurityLinkCard";
import { RecoveryError, errorMessage } from "../../components/account/RecoveryPrimitives";
import useEmailLinkToken from "../../hooks/useEmailLinkToken";
import api from "../../services/api";
export default function AccountRecoveryDisputePage() {
  // * Private email-link token.
  const token = useEmailLinkToken();
  // * Request progress, confirmation and feedback.
  const [busy, setBusy] = useState(false),
    [done, setDone] = useState(false),
    [error, setError] = useState("");
  // ---

  // ? Submit recovery dispute.
  const dispute = async () => {
    setBusy(true);
    setError("");
    try {
      await api.post("/recovery/dispute", { token }, { skipGlobalErrorToast: true });
      setDone(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <SecurityLinkCard
      title="Report unauthorized recovery"
      description="Stop a pending account recovery if you did not request it."
      icon={ShieldAlert}
    >
      {/* Dispute confirmation and feedback */}
      <div className="space-y-4">
        <RecoveryError
          message={error || (!token ? "Open the report link from your original email." : "")}
        />
        {done ? (
          <div role="status" className="rounded-xl bg-success-soft p-4 text-success">
            <CheckCircle2 className="mb-2 h-7 w-7" />
            Recovery stopped. Contact support to investigate the request.
          </div>
        ) : (
          <>
            <p className="text-sm leading-6 text-text-secondary">
              Reporting pauses the request and prevents automatic email changes. It does not grant
              access or automatically reverse a completed recovery.
            </p>
            <button
              type="button"
              onClick={dispute}
              disabled={!token || busy}
              className="btn-primary w-full"
            >
              {busy ? (
                <>
                  <LoaderCircle className="h-4 w-4 animate-spin" /> Reporting…
                </>
              ) : (
                "I did not request this"
              )}
            </button>
          </>
        )}
        <Link to="/contact" className="btn-outline w-full">
          Contact support
        </Link>
      </div>
    </SecurityLinkCard>
  );
}
