import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { CheckCircle2, ChevronLeft, Clock, LoaderCircle, Mail, ShieldCheck } from "lucide-react";
import { useAppSelector } from "../../store/store";
import AccountShell, {
  AccountPageHeader,
  AccountSection,
} from "../../components/account/AccountShell";
import { ConfirmModal } from "../../components/ui/ConfirmModal";
import api from "../../services/api";

const APPROVAL_STEPS = [
  { key: "oldConfirmed", label: "Current email" },
  { key: "newConfirmed", label: "New email" },
];
const requestError = (error) =>
  error?.response?.data?.message || "Something went wrong. Please try again.";

export default function EmailChangePage() {
  // * Signed-in account, Query cache.
  const user = useAppSelector((s) => s.auth.user);
  const queryClient = useQueryClient();
  // * Query key.
  const queryKey = ["account", "email-change", user?._id];
  // * New email draft, cancellation dialog and feedback.
  const [email, setEmail] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [notice, setNotice] = useState("");
  // * Current request query.
  const query = useQuery({
    queryKey,
    queryFn: async () =>
      (await api.get("/auth/email-change", { skipGlobalErrorToast: true })).data.data,
    enabled: Boolean(user?._id),
    refetchOnWindowFocus: true,
    refetchInterval: 15000,
    retry: false,
  });
  // ---

  // ? Refresh email change status.
  const refresh = () => queryClient.invalidateQueries({ queryKey });
  // * Email change request and cancellation mutations.
  const start = useMutation({
    mutationFn: (newEmail) =>
      api.post("/auth/email-change", { email: newEmail }, { skipGlobalErrorToast: true }),
    onSuccess: async () => {
      setNotice("Confirmation links were sent to both inboxes.");
      setEmail("");
      await refresh();
    },
  });
  const cancel = useMutation({
    mutationFn: () => api.delete("/auth/email-change", { skipGlobalErrorToast: true }),
    onSuccess: async () => {
      setCancelOpen(false);
      setNotice("Email change cancelled.");
      await refresh();
    },
  });
  // * Current request and pending mutation state.
  const pending = query.data;
  const busy = start.isPending || cancel.isPending;
  // ---

  // ? Submit form.
  const submit = (event) => {
    event.preventDefault();
    setNotice("");
    start.mutate(email.trim());
  };
  return (
    <AccountShell>
      {/* Email change heading */}
      <AccountPageHeader
        icon={Mail}
        title="Change email address"
        description="Protect your account by confirming both your current and your new email address."
      />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_16rem]">
        {/* Email verification workflow */}
        <AccountSection
          icon={Mail}
          title="Email verification"
          description="Your current email stays active until both inboxes approve."
        >
          <div className="space-y-4">
            <div className="rounded-xl border border-border-soft bg-background-soft p-4">
              <p className="text-xs font-semibold text-text-secondary">Current email address</p>
              <p className="mt-1 break-all font-semibold text-text">{user?.email}</p>
            </div>
            {notice && (
              <p role="status" className="rounded-xl bg-success-soft p-3 text-sm text-success">
                {notice}
              </p>
            )}
            {(start.error || cancel.error) && (
              <p role="alert" className="rounded-xl bg-error-soft p-3 text-sm text-destructive">
                {requestError(start.error || cancel.error)}
              </p>
            )}
            {query.isPending ? (
              <div role="status" className="flex items-center gap-2 text-sm text-primary">
                <LoaderCircle className="h-5 w-5 animate-spin" /> Loading email change status…
              </div>
            ) : query.isError ? (
              <div role="alert" className="space-y-2">
                <p className="text-sm text-destructive">{requestError(query.error)}</p>
                <button type="button" className="btn-outline" onClick={() => query.refetch()}>
                  Retry
                </button>
              </div>
            ) : pending ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-primary/20 bg-accent-soft p-4">
                  <p className="text-xs font-semibold text-text-secondary">
                    Requested email address
                  </p>
                  <p className="mt-1 break-all font-semibold text-text">{pending.newEmail}</p>
                </div>
                {APPROVAL_STEPS.map((step) => (
                  <div
                    key={step.key}
                    className="flex items-center gap-3 rounded-xl border border-border-soft p-3"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-background-soft">
                      {pending[step.key] ? (
                        <CheckCircle2 className="h-5 w-5 text-success" />
                      ) : (
                        <Clock className="h-5 w-5 text-primary" />
                      )}
                    </span>
                    <div>
                      <p className="font-semibold text-text">{step.label}</p>
                      <p className="text-xs text-text-secondary">
                        {pending[step.key] ? "Confirmed" : "Awaiting confirmation"}
                      </p>
                    </div>
                  </div>
                ))}
                <p className="text-xs leading-5 text-text-secondary">
                  Expires {new Date(pending.expiresAt).toLocaleString()}. Check both inboxes. If the
                  links expire, start another request.
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setCancelOpen(true)}
                  className="btn-outline w-full"
                >
                  Cancel request
                </button>
              </div>
            ) : (
              <form onSubmit={submit} className="space-y-4">
                <label className="block text-sm font-semibold text-text" htmlFor="new-email">
                  New email address <span className="text-destructive">*</span>
                </label>
                <input
                  id="new-email"
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="account-field w-full"
                  placeholder="you@example.com"
                />
                <p className="text-xs leading-5 text-text-secondary">
                  Both links expire in 30 minutes. Once both are confirmed, you will be signed out
                  on all devices.
                </p>
                <button
                  type="submit"
                  disabled={busy || !email.trim() || email.trim().toLowerCase() === user?.email}
                  className="btn-primary w-full"
                >
                  {busy ? (
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                  ) : (
                    <Mail className="h-4 w-4" />
                  )}{" "}
                  Send confirmation links
                </button>
              </form>
            )}
          </div>
        </AccountSection>
        {/* Account change guidance */}
        <AccountSection icon={ShieldCheck} title="What changes?">
          <p className="text-sm leading-6 text-text-secondary">
            Your orders, wishlist and addresses stay with your account. Your Nriju sign-in email and
            recovery address change. Previously linked Google sign-in remains linked to the same
            Google identity, not the new email address.
          </p>
          <Link to="/account/profile" className="btn-outline mt-5 w-full">
            <ChevronLeft className="h-4 w-4" /> Personal details
          </Link>
          <Link
            to="/account-recovery"
            className="mt-4 block text-center text-sm font-semibold text-primary underline"
          >
            Can't access your old email?
          </Link>
        </AccountSection>
      </div>
      {/* Cancellation confirmation */}
      <ConfirmModal
        open={cancelOpen}
        title="Cancel email change?"
        description="Both confirmation links will stop working. Your current email will stay unchanged."
        confirmLabel="Cancel request"
        variant="destructive"
        onCancel={() => !cancel.isPending && setCancelOpen(false)}
        onConfirm={() => {
          setCancelOpen(false);
          cancel.mutate();
        }}
      />
    </AccountShell>
  );
}
