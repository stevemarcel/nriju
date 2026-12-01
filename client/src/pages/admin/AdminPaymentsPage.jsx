import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  RefreshCw,
  CreditCard,
  ShieldAlert,
  ChevronDown,
  Check,
  Eye,
  Clock,
  CheckCircle2,
} from "lucide-react";
import {
  AdminPageHeader,
  AdminFilterBar,
  AdminSearchInput,
  AdminTableHeader,
  AdminStatCard,
  AdminTablePagination,
  ADMIN_TABLE_HEAD_ROW_CLASS,
  StatusPill,
  TableSkeleton,
  EmptyState,
} from "../../components/admin/AdminPrimitives";
import Dropdown from "../../components/ui/Dropdown";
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
const PAYMENT_STATUS = {
  review: { label: "Needs review", cls: "bg-amber-100 text-amber-800" },
  pending: { label: "Pending", cls: "bg-amber-100 text-amber-800" },
  success: { label: "Verified", cls: "bg-success-soft text-success" },
  failed: { label: "Failed", cls: "bg-error-soft text-destructive" },
  abandoned: { label: "Abandoned", cls: "bg-background-soft text-text-secondary" },
  refunded: { label: "Refunded", cls: "bg-background-soft text-text-secondary" },
};
const PAGE_SIZE = 25;
const money = (value) => (Number.isSafeInteger(value) ? formatNaira(value) : "-");
const readable = (value) => String(value || "Not checked").replaceAll("_", " ");
const PaymentRow = ({ payment, onRefresh }) => {
  // * Keep transaction details open during verification and refresh.
  const [expanded, setExpanded] = useState(false);
  // * Gateway verification remains attached to this transaction, not the selected filter.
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
  // * Derive review state before presenting the gateway result.
  const order = payment.order;
  const status = payment.reviewReason ? "review" : payment.status;
  const detailId = `payment-details-${payment._id}`;

  return (
    <>
      {/* Transaction summary */}
      <tr className="nr-hover-tint">
        <td className="px-4 py-3">
          <p className="font-semibold text-text">{order?.orderNumber || "Order unavailable"}</p>
          <p className="mt-1 max-w-64 break-all text-xs text-text-secondary">
            {payment.paystackRef}
          </p>
        </td>
        <td className="px-4 py-3 text-right font-semibold tabular-nums">{money(payment.amount)}</td>
        <td className="px-4 py-3 text-right tabular-nums">{money(payment.chargedAmount)}</td>
        <td className="px-4 py-3">
          <StatusPill status={status} map={PAYMENT_STATUS} />
        </td>
        <td className="px-4 py-3 text-xs capitalize text-text-secondary">
          {readable(payment.gatewayDomain)}
        </td>
        <td className="px-4 py-3 text-right">
          <button
            type="button"
            className="btn-ghost btn-compact whitespace-nowrap"
            aria-expanded={expanded}
            aria-controls={detailId}
            onClick={() => setExpanded((value) => !value)}
          >
            <Eye className="h-4 w-4" aria-hidden="true" /> Details
            <ChevronDown
              className={`h-3.5 w-3.5 ${expanded ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>
        </td>
      </tr>
      {/* Gateway evidence and verification */}
      <tr id={detailId} hidden={!expanded}>
        <td colSpan={6} className="bg-background p-4 sm:p-5">
          <div className="space-y-4">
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
                  payment.checkedAt
                    ? new Date(payment.checkedAt).toLocaleString("en-NG")
                    : "Not checked",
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
                    follow your documented refund or reconciliation procedure. Do not manually mark
                    the order paid.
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
          </div>
        </td>
      </tr>
    </>
  );
};
export default function AdminPaymentsPage() {
  // * List filters and pagination.
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  // * Fetch only the current filtered page.
  const query = useQuery({
    queryKey: ["admin-payments", status, search, page],
    queryFn: async () =>
      (await api.get("/payments/admin", { params: { status, search, page } })).data,
    retry: false,
  });
  // * Use server totals; a page is not a global status count.
  const total = query.data?.meta?.total || 0;
  const limit = query.data?.meta?.limit || PAGE_SIZE;
  const payments = query.data?.data || [];
  // * The gateway endpoint exposes a filtered total, not global status totals.
  const visibleReview = payments.filter(
    (payment) => payment.reviewReason || payment.status === "review",
  ).length;
  const visibleVerified = payments.filter(
    (payment) => !payment.reviewReason && payment.status === "success",
  ).length;
  const visiblePending = payments.filter(
    (payment) => !payment.reviewReason && payment.status === "pending",
  ).length;

  // ? Reset pagination when the active filter changes.
  const selectStatus = (value) => {
    setStatus(value);
    setPage(1);
  };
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
      {/* Page-level figures (not global accounting totals) */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStatCard
          label="Matching transactions"
          value={query.isError ? "Unavailable" : total}
          icon={CreditCard}
          loading={query.isPending}
        />
        <AdminStatCard
          label="Verified on this page"
          value={query.isError ? "Unavailable" : visibleVerified}
          icon={CheckCircle2}
          tone="success"
          loading={query.isPending}
        />
        <AdminStatCard
          label="Pending on this page"
          value={query.isError ? "Unavailable" : visiblePending}
          icon={Clock}
          tone="warning"
          loading={query.isPending}
        />
        <AdminStatCard
          label="Needs review on this page"
          value={query.isError ? "Unavailable" : visibleReview}
          icon={ShieldAlert}
          tone="warning"
          loading={query.isPending}
        />
      </div>
      {/* Filters */}
      <AdminFilterBar
        filterCount={1}
        ariaLabel="Payment filters"
        search={
          <AdminSearchInput
            value={search}
            onChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
            placeholder="Order number or reference"
            ariaLabel="Search payments"
          />
        }
      >
        <Dropdown
          color="primary"
          noBorder
          fullWidth
          openOnHover={false}
          trigger={FILTERS.find((item) => item.value === status)?.label}
          ariaLabel="Filter payment status"
          menuClassName="min-w-48"
        >
          {FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => selectStatus(item.value)}
              className={`flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-sm nr-hover-tint ${status === item.value ? "bg-accent-soft font-semibold text-primary" : "text-text"}`}
            >
              {item.label}
              {status === item.value && <Check className="h-4 w-4" aria-hidden="true" />}
            </button>
          ))}
        </Dropdown>
      </AdminFilterBar>
      {/* Transactions */}
      <section className="admin-panel overflow-hidden">
        <AdminTableHeader
          title="Paystack transactions"
          description="Verification does not create a new charge."
          total={total}
          countLabel="transactions"
        />
        {query.isPending ? (
          <TableSkeleton rows={6} cols={6} />
        ) : query.isError ? (
          <div role="alert" className="p-5 text-sm text-destructive">
            Could not load payments.{" "}
            <button type="button" className="btn-outline ml-2" onClick={() => query.refetch()}>
              Retry
            </button>
          </div>
        ) : !payments.length ? (
          <EmptyState
            icon={<CreditCard className="mx-auto h-10 w-10 text-text-secondary" />}
            title="No matching transactions"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[56rem] text-sm">
              <thead>
                <tr className={ADMIN_TABLE_HEAD_ROW_CLASS}>
                  <th scope="col" className="px-4 py-4 text-left">
                    Order / reference
                  </th>
                  <th scope="col" className="px-4 py-4 text-right">
                    Expected
                  </th>
                  <th scope="col" className="px-4 py-4 text-right">
                    Charged
                  </th>
                  <th scope="col" className="px-4 py-4 text-left">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-4 text-left">
                    Environment
                  </th>
                  <th scope="col" className="px-4 py-4 text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="admin-table divide-y divide-border">
                {payments.map((payment) => (
                  <PaymentRow
                    key={payment._id}
                    payment={payment}
                    onRefresh={() => query.refetch()}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
        <AdminTablePagination page={page} total={total} limit={limit} onChange={setPage} />
      </section>
    </div>
  );
}
