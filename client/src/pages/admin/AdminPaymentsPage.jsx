import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { RefreshCw, CreditCard, ShieldAlert, ChevronLeft, ChevronRight } from "lucide-react";
import { AdminPageHeader } from "../../components/admin/AdminPrimitives";
import api from "../../services/api";
import { formatNaira } from "../../utils/formatMoney";
import { toast } from "sonner";
const FILTERS = [
  { value: "", label: "All payments" },
  { value: "review", label: "Needs review" },
  { value: "pending", label: "Pending" },
  { value: "success", label: "Verified" },
  { value: "failed", label: "Failed" },
  { value: "abandoned", label: "Abandoned" },
  { value: "refunded", label: "Refunded" },
];
const money = (value) => (Number.isSafeInteger(value) ? formatNaira(value) : "—");
const readable = (value) => String(value || "Not checked").replaceAll("_", " ");
const PaymentRow = ({ payment, onRefresh }) => {
  const verify = useMutation({
    mutationFn: async () =>
      (await api.post(`/payments/admin/${payment._id}/verify`, {}, { skipGlobalErrorToast: true }))
        .data.data,
    onSuccess: async (data) => {
      await onRefresh();
      toast.info(
        data.status === "success"
          ? "Payment verified."
          : data.status === "review"
            ? "Payment requires reconciliation. Do not fulfil or charge again."
            : "Gateway status refreshed.",
      );
    },
    onError: (error) => toast.error(error?.response?.data?.message || "Unable to verify payment."),
  });
  const order = payment.order;
  return (
    <article className="rounded-card border border-border bg-background p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap justify-between gap-3">
        <div>
          <p className="font-heading text-lg font-bold text-text">
            {order?.orderNumber || "Order unavailable"}
          </p>
          <p className="mt-1 break-all text-xs text-text-secondary">{payment.paystackRef}</p>
        </div>
        <span
          className={`self-start rounded-full px-3 py-1 text-xs font-semibold capitalize ${payment.reviewReason ? "bg-amber-100 text-amber-800" : payment.status === "success" ? "bg-emerald-100 text-emerald-800" : "bg-background-soft text-text-secondary"}`}
        >
          {payment.reviewReason ? "Needs review" : readable(payment.status)}
        </span>
      </div>
      <dl className="grid gap-3 text-sm sm:grid-cols-3 lg:grid-cols-5">
        {[
          ["Expected", money(payment.amount)],
          ["Requested", money(payment.requestedAmount)],
          ["Charged", money(payment.chargedAmount)],
          ["Gateway fee", money(payment.gatewayFee)],
          ["Customer fee", money(payment.customerFee)],
          ["Gateway status", readable(payment.gatewayStatus)],
          ["Environment", readable(payment.gatewayDomain)],
          ["Order status", readable(order?.status)],
          ["Order payment", readable(order?.paymentStatus)],
          [
            "Last checked",
            payment.checkedAt ? new Date(payment.checkedAt).toLocaleString("en-NG") : "Not checked",
          ],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-background-soft p-3">
            <dt className="text-xs text-text-secondary">{k}</dt>
            <dd className="mt-1 font-semibold capitalize text-text wrap-break-word">{v}</dd>
          </div>
        ))}
      </dl>
      {payment.reviewReason && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <ShieldAlert className="h-5 w-5 shrink-0" />
          <div>
            <strong className="capitalize">{readable(payment.reviewReason)}</strong>
            <p>
              Re-verify the transaction. If the conflict remains, use Paystack's dashboard and
              follow your documented refund or reconciliation procedure. Do not manually mark the
              order paid.
            </p>
          </div>
        </div>
      )}
      <button
        type="button"
        className="btn-outline"
        disabled={verify.isPending}
        onClick={() => verify.mutate()}
      >
        <RefreshCw className={`h-4 w-4 ${verify.isPending ? "animate-spin" : ""}`} />
        {verify.isPending ? "Verifying…" : "Verify with Paystack"}
      </button>
    </article>
  );
};
export default function AdminPaymentsPage() {
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["admin-payments", status, search, page],
    queryFn: async () =>
      (await api.get("/payments/admin", { params: { status, search, page } })).data,
    retry: false,
  });
  const total = query.data?.meta?.total || 0;
  const pages = Math.max(1, Math.ceil(total / 25));
  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="Payments"
        subtitle="Verify online transactions and investigate payment discrepancies."
        action={
          <button
            className="btn-outline"
            type="button"
            disabled={query.isFetching}
            onClick={() => query.refetch()}
          >
            <RefreshCw className={`h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} /> Refresh
          </button>
        }
      />
      <div className="rounded-card border border-border bg-background p-4 space-y-3">
        <div className="flex items-center gap-2 font-semibold text-text">
          <CreditCard className="h-5 w-5 text-primary" /> Paystack transactions
        </div>
        <input
          aria-label="Search orders or payment references"
          placeholder="Search by order number or reference"
          className="account-field w-full"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <div className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={status === f.value}
              className={status === f.value ? "btn-primary" : "btn-outline"}
              onClick={() => {
                setStatus(f.value);
                setPage(1);
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-text-secondary">
          {total} transactions. Verification is read-only at Paystack and does not create a new
          charge.
        </p>
      </div>
      {query.isPending ? (
        <div className="account-card text-text-secondary" role="status">
          Loading transactions…
        </div>
      ) : query.isError ? (
        <div className="account-card" role="alert">
          Could not load payments.{" "}
          <button type="button" className="btn-outline" onClick={() => query.refetch()}>
            Retry
          </button>
        </div>
      ) : query.data?.data?.length ? (
        query.data.data.map((p) => (
          <PaymentRow key={p._id} payment={p} onRefresh={() => query.refetch()} />
        ))
      ) : (
        <div className="account-card text-text-secondary">No matching transactions.</div>
      )}
      <div className="flex flex-wrap justify-center items-center gap-3">
        <button
          className="btn-outline"
          type="button"
          disabled={page <= 1}
          onClick={() => setPage((p) => p - 1)}
        >
          <ChevronLeft className="h-4 w-4" /> Previous
        </button>
        <span className="text-sm text-text-secondary">
          Page {page} of {pages}
        </span>
        <button
          className="btn-outline"
          type="button"
          disabled={page >= pages}
          onClick={() => setPage((p) => p + 1)}
        >
          Next <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
