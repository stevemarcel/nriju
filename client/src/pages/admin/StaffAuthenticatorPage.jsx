import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  Smartphone,
  Copy,
  LoaderCircle,
  CheckCircle2,
  LogOut,
} from "lucide-react";
import { useAppDispatch, useAppSelector } from "../../store/store";
import { clearAuth, setUser } from "../../slices/authSlice";
import { AdminCircleCheckbox } from "../../components/admin/AdminModalPrimitives";
import StaffIdentityVerification from "../../components/admin/StaffIdentityVerification";
import {
  RecoveryLoading,
  RecoveryError,
  RecoveryField,
  errorMessage,
} from "../../components/account/RecoveryPrimitives";
import api from "../../services/api";
const BASE = "/staff-authenticator";
const opts = { skipGlobalErrorToast: true };
const QR = ({ matrix }) => {
  // * QR dimensions and SVG path with quiet-zone padding.
  const n = matrix.length + 8;
  const path = matrix
    .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x + 4} ${y + 4}h1v1h-1z` : "")))
    .join("");
  return (
    <svg
      viewBox={`0 0 ${n} ${n}`}
      className="h-auto w-full max-w-56"
      role="img"
      aria-label="Authenticator setup QR code"
      shapeRendering="crispEdges"
    >
      <rect width={n} height={n} fill="white" />
      <path d={path} fill="black" />
    </svg>
  );
};
export default function StaffAuthenticatorPage() {
  // * Session actions, navigation, query cache and current staff account.
  const dispatch = useAppDispatch(),
    navigate = useNavigate(),
    client = useQueryClient();
  const { user } = useAppSelector((s) => s.auth);
  // * Authenticator enrollment, scoped grant and emergency code state.
  const [verificationKey, setVerificationKey] = useState(0);
  const [purpose, setPurpose] = useState(""),
    [grant, setGrant] = useState(""),
    [enrollment, setEnrollment] = useState(null),
    [code, setCode] = useState(""),
    [codes, setCodes] = useState([]),
    [saved, setSaved] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  // * Query.
  const query = useQuery({
    queryKey: ["staff-authenticator", user?._id],
    queryFn: async () => (await api.get(`${BASE}/status`, opts)).data.data,
    retry: false,
    staleTime: 0,
  });
  // * Current authenticator status and required workflow.
  const data = query.data;
  const activePurpose = purpose || (!data?.ready ? "enroll" : "");
  // ---

  // ? Execute the verification request and maintain loading/error state.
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
  // ? Choose.
  const choose = (value) => {
    setPurpose(value);
    setVerificationKey((k) => k + 1);
    setGrant("");
    setEnrollment(null);
    setCode("");
    setError("");
  };
  // ? Begin the selected authenticator workflow.
  const begin = () =>
    run(async () => {
      const result = (
        await api.post(
          `${BASE}/${activePurpose === "codes" ? "codes" : "enrollment"}`,
          { grant },
          opts,
        )
      ).data.data;
      setGrant("");
      if (activePurpose === "codes") {
        setCodes(result.codes);
        setSaved(false);
        setPurpose("");
        await query.refetch();
      } else setEnrollment(result);
    });
  // ? Confirm authenticator enrollment with the supplied code.
  const confirm = () =>
    run(async () => {
      const result = (
        await api.post(`${BASE}/enrollment/confirm`, { id: enrollment.id, code }, opts)
      ).data.data;
      setCodes(result.codes);
      setSaved(false);
      setEnrollment(null);
      setCode("");
      setPurpose("");
      dispatch(setUser({ ...user, staffAuthenticatorReady: true }));
      await query.refetch();
      await client.invalidateQueries({ queryKey: ["admin"] });
    });
  // ? Logout.
  const logout = async () => {
    try {
      await api.post("/auth/logout");
    } finally {
      dispatch(clearAuth());
      client.clear();
      navigate("/login", { replace: true });
    }
  };
  return (
    <main className="min-h-screen bg-background-soft px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-2xl space-y-5">
        {/* Navigation and logout */}
        <div className="flex flex-wrap justify-between gap-3">
          <Link to={data?.ready ? "/admin" : "/account"} className="btn-outline">
            <ChevronLeft className="h-4 w-4" /> {data?.ready ? "Admin portal" : "My account"}
          </Link>
          <button type="button" className="btn-danger" onClick={logout}>
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
        {/* Authenticator status */}
        <header className="admin-panel p-4 sm:p-6">
          <div className="flex items-center gap-4">
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-accent-soft text-primary">
              <ShieldCheck className="h-7 w-7" />
            </span>
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-primary">
                Staff security
              </p>
              <h1 className="font-heading text-2xl font-bold sm:text-3xl">Staff authenticator</h1>
              <p className="mt-1 text-sm text-text-secondary">
                One-time setup for secure account recovery decisions. No extra code at normal
                sign-in.
              </p>
            </div>
          </div>
        </header>
        {query.isPending ? (
          <RecoveryLoading label="Checking authenticator status…" />
        ) : query.isError && !data ? (
          <section className="admin-panel p-4 sm:p-6">
            <RecoveryError message={errorMessage(query.error)} />
            <button type="button" className="btn-outline mt-3" onClick={() => query.refetch()}>
              Try again
            </button>
          </section>
        ) : (
          <>
            <RecoveryError message={error} />
            {codes.length > 0 ? (
              <section className="admin-panel p-4 sm:p-6 space-y-4">
                <h2 className="flex items-center gap-2 font-heading text-xl font-bold">
                  <KeyRound className="h-5 w-5 text-primary" /> Save emergency recovery codes
                </h2>
                <p className="text-sm text-text-secondary">
                  Each code works once to replace a lost authenticator. These codes cannot approve
                  customer recovery requests. Store them securely offline. They will not be shown
                  again.
                </p>
                {/* Recovery code guidance */}
                <div className="grid gap-2 rounded-xl border border-border-soft bg-background-soft p-3 sm:grid-cols-2">
                  {codes.map((value) => (
                    <code
                      key={value}
                      className="break-all rounded-md bg-background p-2 text-xs font-semibold select-all"
                    >
                      {value}
                    </code>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() =>
                    navigator.clipboard
                      .writeText(codes.join("\n"))
                      .catch(() =>
                        setError("Clipboard unavailable. Copy the displayed codes manually."),
                      )
                  }
                >
                  <Copy className="h-4 w-4" /> Copy codes
                </button>
                <AdminCircleCheckbox checked={saved} onChange={setSaved}>
                  I have saved these codes securely.
                </AdminCircleCheckbox>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!saved}
                  onClick={() => {
                    setCodes([]);
                    navigate("/admin", { replace: true });
                  }}
                >
                  Continue to Admin Portal <ChevronRight className="h-4 w-4" />
                </button>
              </section>
            ) : enrollment ? (
              <section className="admin-panel p-4 sm:p-6 space-y-4">
                <h2 className="flex items-center gap-2 font-heading text-xl font-bold">
                  <Smartphone className="h-5 w-5 text-primary" /> Connect your authenticator
                </h2>
                <p className="text-sm text-text-secondary">
                  Open Google Authenticator, Microsoft Authenticator or another TOTP app. Add a new
                  account and scan this QR code.
                </p>
                {/* Authenticator QR code */}
                <div className="mx-auto flex max-w-64 justify-center rounded-xl border border-border-soft bg-white p-3">
                  <QR matrix={enrollment.matrix} />
                </div>
                {/* Manual setup details */}
                <details className="rounded-xl border border-border-soft p-3">
                  <summary className="cursor-pointer text-sm font-semibold text-primary">
                    Enter a setup key manually
                  </summary>
                  <p className="mt-2 break-all font-mono text-sm select-all">{enrollment.key}</p>
                  <p className="mt-2 text-xs text-text-secondary">
                    Time based · SHA-1 · 6 digits · 30 seconds
                  </p>
                </details>
                {/* New authenticator code */}
                <RecoveryField label="Code from your new authenticator" required>
                  <input
                    className="admin-field"
                    value={code}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  />
                </RecoveryField>
                {/* Enrollment actions */}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy || code.length !== 6}
                    className="btn-primary"
                    onClick={confirm}
                  >
                    {busy ? (
                      <LoaderCircle className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}{" "}
                    Verify & connect
                  </button>
                  <button
                    type="button"
                    className="btn-outline"
                    disabled={busy}
                    onClick={() => choose(data.ready ? "replace" : "enroll")}
                  >
                    Start again
                  </button>
                </div>
              </section>
            ) : (
              <section className="admin-panel p-4 sm:p-6 space-y-4">
                <h2 className="font-heading text-xl font-bold">
                  {data.ready ? "Authenticator connected" : "Authenticator setup required"}
                </h2>
                {data.ready ? (
                  <>
                    <p className="flex items-center gap-2 text-sm font-semibold text-success">
                      <CheckCircle2 className="h-4 w-4" /> Ready for recovery decisions
                    </p>
                    <p className="text-sm text-text-secondary">
                      {data.recoveryRemaining} emergency codes remaining.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        className="btn-outline"
                        type="button"
                        onClick={() => choose("replace")}
                      >
                        Replace authenticator
                      </button>
                      <button className="btn-outline" type="button" onClick={() => choose("codes")}>
                        Regenerate codes
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-text-secondary">
                    All Admins and the Super Admin must connect an authenticator before entering the
                    Admin Portal.{" "}
                    {data.legacy
                      ? "Verify your existing authenticator first, then scan a new QR code."
                      : "Verify your account identity first."}
                  </p>
                )}
                {activePurpose && (
                  <>
                    <StaffIdentityVerification
                      key={`${activePurpose}:${verificationKey}`}
                      purpose={activePurpose}
                      onVerified={setGrant}
                      disabled={busy}
                    />
                    <button
                      type="button"
                      className="btn-primary w-full"
                      disabled={!grant || busy}
                      onClick={begin}
                    >
                      {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
                      {activePurpose === "codes"
                        ? "Generate new emergency codes"
                        : "Continue to authenticator setup"}{" "}
                      <ChevronRight className="h-4 w-4" />
                    </button>
                    {data.ready && (
                      <button type="button" className="btn-outline" onClick={() => choose("")}>
                        Cancel
                      </button>
                    )}
                  </>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
