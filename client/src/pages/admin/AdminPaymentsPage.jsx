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
import StaffIdentityVerification from "../../components/admin/StaffIdentityVerification";
import { useAppSelector } from "../../store/store";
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
  // * Only the Super Admin may authorize a new refund or resume an uncertain submission.
  const isSuperAdmin = useAppSelector((state) => state.auth.user?.role === "superAdmin");
  // * Intent, grant, acknowledged state.
  const [intent, setIntent] = useState(null);
  const [grant, setGrant] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  // * Refund identity, amount, environment and authorization eligibility.
  const refund = payment.refund;
  const kind = refund?.kind || payment.refundKind;
  const refundAmount = refund?.amount ?? payment.chargedAmount;
  const domain = refund?.domain || payment.gatewayDomain;
  const canAuthorize =
    isSuperAdmin &&
    Boolean(kind) &&
    (!refund || refund.state === "authorized") &&
    ["test", "live"].includes(domain);
  const intentMatches =
    intent && intent.amount === refundAmount && intent.kind === kind && intent.domain === domain;
  // * Refresh even after a timeout: authorization may have committed before the response failed.
  const submit = useMutation({
    mutationFn: async () =>
      api.post(
        `/payments/admin/${payment._id}/refund`,
        { ...intent, grant },
        { skipGlobalErrorToast: true },
      ),
    onSuccess: () => toast.info("Refund request checked. Review its status below."),
    onError: (error) =>
      toast.error(
        error?.response?.data?.message ||
          "Refund outcome uncertain. Check its status before retrying.",
      ),
    onSettled: async () => {
      setIntent(null);
      setGrant("");
      setAcknowledged(false);
      await onRefresh();
    },
  });
  // * Gateway verification remains attached to this transaction, not the selected filter.
  const verify = useMutation({
    mutationFn: async () =>
      (await api.post(`/payments/admin/${payment._id}/verify`, {}, { skipGlobalErrorToast: true }))
        .data.data,
    onSuccess: async (data) => {
      await onRefresh();
      const updatedRefund = data.order?.refunds?.find(
        (entry) => entry.reference === refund?.reference,
      );
      toast.info(
        updatedRefund
          ? `Refund status: ${readable(updatedRefund.state)}.`
          : data.status === "success"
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
  // * Display fields for gateway verification evidence.
  const paymentDetails = [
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
  ];

  // * Optional provider-verified refund record.
  const refundDetails = refund
    ? [
        ["Reference", refund.reference],
        ["Amount", money(refund.amount)],
        ["Status", readable(refund.state)],
        ["Type", readable(refund.kind)],
        ["Environment", refund.domain],
        [
          "Completion verified",
          refund.processedAt
            ? new Date(refund.processedAt).toLocaleString("en-NG")
            : "Not yet verified",
        ],
      ]
    : [];

  // ? Close the authorization panel and discard its local confirmation.
  const closeRefund = () => {
    setIntent(null);
    setGrant("");
    setAcknowledged(false);
  };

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
            onClick={() => {
              if (expanded) closeRefund();
              setExpanded((value) => !value);
            }}
            disabled={submit.isPending}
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
            {/* Gateway evidence fields */}
            <dl className="grid gap-3 text-sm sm:grid-cols-3 lg:grid-cols-5">
              {paymentDetails.map(([k, v]) => (
                <div key={k} className="rounded-xl bg-background-soft p-3">
                  <dt className="text-xs text-text-secondary">{k}</dt>
                  <dd className="mt-1 font-semibold capitalize text-text wrap-break-word">{v}</dd>
                </div>
              ))}
            </dl>
            {/* Durable refund history */}
            {refund && (
              <section className="admin-panel p-4 space-y-2" aria-label="Refund record">
                <h3 className="font-heading font-bold">Refund record</h3>
                <dl className="grid gap-3 text-sm sm:grid-cols-3">
                  {refundDetails.map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-xs text-text-secondary">{label}</dt>
                      <dd className="font-semibold wrap-break-word">{value}</dd>
                    </div>
                  ))}
                </dl>
                {refund.kind === "primary" && (
                  <p className="text-sm text-text-secondary">
                    Stock is not automatically returned to inventory. Inspect and reconcile it
                    separately.
                  </p>
                )}
                {refund.state === "needs-attention" && (
                  <p className="text-sm text-text-secondary">
                    Resolve this existing refund in Paystack and recheck it here. Do not create
                    another refund.
                  </p>
                )}
                {refund.state === "failed" && (
                  <p className="text-sm text-text-secondary">
                    Refund failed. Keep this transaction under review and contact Paystack support
                    before any further financial action.
                  </p>
                )}
                {refund.state === "processed" && (
                  <p className="text-sm text-text-secondary">
                    Paystack has processed this refund. The customer's bank may take additional time
                    to credit the account.
                  </p>
                )}
              </section>
            )}
            {/* Unresolved payment review */}
            {payment.reviewReason && !refund && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                <ShieldAlert className="h-5 w-5 shrink-0" />
                <div>
                  <strong className="capitalize">{readable(payment.reviewReason)}</strong>
                  <p>
                    Re-verify the transaction. If an eligible late or duplicate charge remains, the
                    Super Admin can authorize its refund below. Other conflicts require manual
                    reconciliation. Do not manually mark the order paid.
                  </p>
                </div>
              </div>
            )}
            <button
              type="button"
              className="btn-outline"
              disabled={verify.isPending || submit.isPending}
              onClick={() => verify.mutate()}
            >
              <RefreshCw className={`h-4 w-4 ${verify.isPending ? "animate-spin" : ""}`} />
              {verify.isPending
                ? "Verifying…"
                : refund
                  ? "Check refund with Paystack"
                  : "Verify with Paystack"}
            </button>
            {/* Explicit financial authorization */}
            {canAuthorize && expanded && (
              <section className="admin-panel p-4 space-y-3">
                {!intent ? (
                  <button
                    type="button"
                    className="btn-outline"
                    disabled={verify.isPending || submit.isPending}
                    onClick={() => setIntent({ amount: refundAmount, kind, domain })}
                  >
                    {refund ? "Resume authorized refund" : "Authorize full refund"}
                  </button>
                ) : (
                  <>
                    <h3 className="font-heading font-bold">
                      {refund ? "Resume the same refund" : "Authorize a full refund"}
                    </h3>
                    <p className="text-sm text-text-secondary">
                      Refund {money(intent.amount)} to the original payment through Paystack (
                      {intent.domain}).{" "}
                      {intent.kind === "primary"
                        ? "This stops fulfilment; once verified, the order is marked refunded. Stock remains excluded from saleable inventory until separately inspected."
                        : "Only this exceptional charge is refunded; the original order and its stock are not changed."}
                    </p>
                    <label className="flex gap-2 items-start text-sm">
                      <input
                        type="checkbox"
                        className="mt-1 accent-primary"
                        checked={acknowledged}
                        onChange={(event) => setAcknowledged(event.target.checked)}
                        disabled={submit.isPending}
                      />
                      <span>I confirm the amount, environment and order implications.</span>
                    </label>
                    {!intentMatches && (
                      <p className="text-sm text-destructive">
                        Payment details changed. Cancel and review the new amount before
                        authorizing.
                      </p>
                    )}
                    <StaffIdentityVerification
                      purpose="payment:refund"
                      resource={payment._id}
                      onVerified={setGrant}
                      disabled={submit.isPending}
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="btn-danger-solid"
                        disabled={
                          !intentMatches ||
                          !grant ||
                          !acknowledged ||
                          submit.isPending ||
                          verify.isPending
                        }
                        onClick={() => submit.mutate()}
                      >
                        {submit.isPending ? "Checking refund…" : "Submit refund"}
                      </button>
                      <button
                        type="button"
                        className="btn-outline"
                        disabled={submit.isPending}
                        onClick={closeRefund}
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                )}
              </section>
            )}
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
      {/* Payments heading */}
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
              {/* Payment table columns */}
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
              {/* Transaction rows */}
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
        {/* Pagination */}
        <AdminTablePagination page={page} total={total} limit={limit} onChange={setPage} />
      </section>
    </div>
  );
}
