import { useState } from "react";
import {
  CheckCircle2,
  ChevronRight,
  LoaderCircle,
  LockKeyhole,
  ShieldCheck,
  RefreshCw,
} from "lucide-react";
import { RecoveryError, RecoveryField, errorMessage } from "../account/RecoveryPrimitives";
import api from "../../services/api";
const BASE = "/staff-authenticator";
const options = { skipGlobalErrorToast: true };
export default function StaffIdentityVerification({
  purpose,
  resource = "account",
  onVerified,
  disabled = false,
}) {
  const [step, setStep] = useState(null),
    [password, setPassword] = useState(""),
    [code, setCode] = useState(""),
    [method, setMethod] = useState("password"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const run = async (fn) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const update = (data) => {
    const next = { ...step, ...data };
    setStep(next);
    onVerified(next.primaryVerified && next.factorVerified ? next.id : "");
  };
  const reset = () => {
    setStep(null);
    setPassword("");
    setCode("");
    setError("");
    onVerified("");
  };
  const start = () =>
    run(async () => {
      const { data } = await api.post(`${BASE}/step`, { purpose, resource }, options);
      setStep(data.data);
      setMethod(data.data.methods.google ? "google" : "password");
      onVerified("");
    });
  const verifyPassword = () =>
    run(async () => {
      const value = password;
      setPassword("");
      const { data } = await api.post(
        `${BASE}/step/${step.id}/password`,
        { password: value },
        options,
      );
      update(data.data);
    });
  const verifyFactor = () =>
    run(async () => {
      const value = code.trim();
      setCode("");
      const { data } = await api.post(`${BASE}/step/${step.id}/factor`, { code: value }, options);
      update(data.data);
    });
  const refresh = () =>
    run(async () => {
      const { data } = await api.get(`${BASE}/step/${step.id}`, options);
      update(data.data);
    });
  const locked = busy || disabled;
  return (
    <div className="space-y-4 rounded-card border border-border-soft bg-background-soft p-4">
      <div className="flex items-center gap-3">
        <ShieldCheck className="h-6 w-6 shrink-0 text-primary" />
        <div>
          <h3 className="font-heading font-bold">Confirm your identity</h3>
          <p className="text-xs text-text-secondary">
            Verify your existing sign-in method before continuing.
          </p>
        </div>
      </div>
      <RecoveryError message={error} />
      {!step ? (
        <button
          type="button"
          className="btn-primary w-full sm:w-auto"
          disabled={locked}
          onClick={start}
        >
          {busy ? (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          ) : (
            <LockKeyhole className="h-4 w-4" />
          )}{" "}
          Start verification
        </button>
      ) : (
        <>
          {!step.primaryVerified ? (
            <>
              {!step.methods.password && !step.methods.google && (
                <RecoveryError message="No configured sign-in method available. Set a password through Password & security first." />
              )}
              <div className="flex flex-wrap gap-2">
                {step.methods.password && (
                  <button
                    type="button"
                    disabled={locked}
                    className={method === "password" ? "btn-primary" : "btn-outline"}
                    onClick={() => setMethod("password")}
                  >
                    {step.methods.legacyPassword
                      ? "Nriju password (if configured)"
                      : "Nriju password"}
                  </button>
                )}
                {step.methods.google && (
                  <button
                    type="button"
                    disabled={locked}
                    className={method === "google" ? "btn-primary" : "btn-outline"}
                    onClick={() => setMethod("google")}
                  >
                    Linked Google account
                  </button>
                )}
              </div>
              {method === "password" && step.methods.password ? (
                <>
                  <RecoveryField label="Current Nriju password" required>
                    <input
                      type="password"
                      autoComplete="current-password"
                      className="account-field min-h-12 rounded-xl py-3 hover:border-primary/40"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={locked}
                    />
                  </RecoveryField>
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={verifyPassword}
                    disabled={locked || !password}
                  >
                    Verify password <ChevronRight className="h-4 w-4" />
                  </button>
                </>
              ) : step.methods.google ? (
                <>
                  <p className="text-sm text-text-secondary">
                    Verify the Google account already linked to your Nriju account. If Google cannot
                    confirm a recent sign-in, sign into Google again or use a configured Nriju
                    password.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {step.googleOrigin && window.location.origin !== step.googleOrigin ? (
                      <>
                        <p className="w-full text-sm leading-6 text-text-secondary">
                          Google verification must start from the configured public site so its
                          callback can use the same session. Open that site and sign in, or choose
                          your Nriju password here.
                        </p>
                        <a
                          className="btn-outline"
                          href={`${step.googleOrigin}${window.location.pathname}`}
                        >
                          Open public site <ChevronRight className="h-4 w-4" />
                        </a>
                      </>
                    ) : (
                      <>
                        <a
                          className="btn-outline"
                          href={`/api/v1${BASE}/google?id=${encodeURIComponent(step.id)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Verify with Google <ChevronRight className="h-4 w-4" />
                        </a>
                        <button
                          type="button"
                          className="btn-outline"
                          disabled={locked}
                          onClick={refresh}
                        >
                          <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} /> Check
                          verification
                        </button>
                      </>
                    )}
                  </div>
                </>
              ) : null}
            </>
          ) : (
            <p className="flex items-center gap-2 text-sm font-semibold text-success">
              <CheckCircle2 className="h-4 w-4" /> Existing identity verified
            </p>
          )}
          {step.primaryVerified && !step.factorVerified && (
            <>
              <RecoveryField
                label={
                  step.allowRecovery
                    ? "Current authenticator or emergency recovery code"
                    : "Current authenticator code"
                }
                required
              >
                <input
                  type="text"
                  inputMode={step.allowRecovery ? "text" : "numeric"}
                  autoComplete="one-time-code"
                  className="account-field min-h-12 rounded-xl py-3 hover:border-primary/40"
                  maxLength={step.allowRecovery ? 40 : 6}
                  value={code}
                  onChange={(e) =>
                    setCode(step.allowRecovery ? e.target.value : e.target.value.replace(/\D/g, ""))
                  }
                  disabled={locked}
                />
              </RecoveryField>
              <button
                type="button"
                className="btn-outline"
                onClick={verifyFactor}
                disabled={locked || !code.trim()}
              >
                Verify code <ChevronRight className="h-4 w-4" />
              </button>
            </>
          )}
          {step.primaryVerified && step.factorVerified && (
            <p className="flex items-center gap-2 text-sm font-semibold text-success">
              <CheckCircle2 className="h-4 w-4" /> Verification complete. Continue within five
              minutes.
            </p>
          )}
          <button
            type="button"
            className="text-sm font-semibold text-primary underline"
            onClick={reset}
            disabled={locked}
          >
            Start verification again
          </button>
        </>
      )}
      {busy && step && (
        <p role="status" className="flex items-center gap-2 text-xs text-primary">
          <LoaderCircle className="h-4 w-4 animate-spin" /> Verifying…
        </p>
      )}
    </div>
  );
}
