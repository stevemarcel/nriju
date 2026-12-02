import { Link, useSearchParams } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import useAccountOrders from "../../hooks/useAccountOrders";
import api from "../../services/api";
import AccountShell, { AccountPageHeader } from "../../components/account/AccountShell";
import {
  CircleAlert,
  KeyRound,
  Package,
  RefreshCw,
  Star,
  Search,
  ChevronDown,
  ReceiptText,
  Download,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { formatNaira } from "../../utils/formatMoney";
import { useAppSelector } from "../../store/store";
import OrderPaymentStatus from "../../components/account/OrderPaymentStatus";
import AccountOrderReviewModal from "../../components/account/AccountOrderReviewModal";

const ACTIVE_ORDER_STATUSES = [
  "pending",
  "confirmed",
  "preparing",
  "ready_for_delivery",
  "ready_for_pickup",
  "on_the_way",
];
const COMPLETED_ORDER_STATUSES = ["delivered", "picked_up"];
const CLOSED_ORDER_STATUSES = ["cancelled", "refunded"];
const DELIVERY_HANDOFF_PAYMENT_METHODS = ["pay_on_delivery", "paystack"];
const ORDER_SKELETON_ITEMS = [0, 1, 2];

const ORDER_FILTERS = [
  { value: "all", label: "All orders" },
  { value: "active", label: "In progress" },
  { value: "ready_for_delivery", label: "Ready for delivery" },
  { value: "ready_for_pickup", label: "Ready for pickup" },
  { value: "completed", label: "Completed" },
  { value: "closed", label: "Cancelled / refunded" },
];

const STATUS_MAP = {
  pending: { label: "Pending", cls: "bg-amber-100 text-amber-700" },
  confirmed: { label: "Confirmed", cls: "bg-blue-100 text-blue-700" },
  preparing: { label: "Preparing", cls: "bg-violet-100 text-violet-700" },
  ready_for_delivery: { label: "Ready for delivery", cls: "bg-cyan-100 text-cyan-700" },
  ready_for_pickup: {
    label: "Ready for Pickup",
    cls: "bg-cyan-100 text-cyan-700",
  },
  on_the_way: { label: "On the Way", cls: "bg-indigo-100 text-indigo-700" },
  delivered: { label: "Delivered", cls: "bg-emerald-100 text-emerald-700" },
  picked_up: { label: "Picked Up", cls: "bg-emerald-100 text-emerald-700" },
  cancelled: { label: "Cancelled", cls: "bg-rose-100 text-rose-700" },
  refunded: { label: "Refunded", cls: "bg-slate-100 text-slate-600" },
};

const ReceiptDownloadButton = ({ order }) => {
  // * Receipt download mutation.
  const download = useMutation({
    mutationFn: async () => {
      const { data, headers } = await api.get(`/orders/${order._id}/receipt`, {
        params: { download: 1 },
        responseType: "blob",
        skipGlobalErrorToast: true,
      });
      // Never save a server error or an HTML response with a misleading PDF extension.
      if (data.type !== "application/pdf" || (await data.slice(0, 5).text()) !== "%PDF-") {
        throw new Error("Expected a PDF receipt");
      }
      const suppliedName = headers["content-disposition"]?.match(
        /filename="([a-zA-Z0-9_-]+\.pdf)"/,
      )?.[1];
      const fallbackName = `RCP-${String(order.orderNumber || order._id).replace(/[^a-zA-Z0-9_-]/g, "-")}.pdf`;
      const url = URL.createObjectURL(data);
      const link = document.createElement("a");
      link.href = url;
      link.download = suppliedName || fallbackName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      // Give browsers time to consume the object URL before releasing it.
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    },
    onError: () =>
      toast.error(
        "Unable to download the PDF receipt. Please try again or open the receipt to print it.",
      ),
  });
  return (
    <button
      type="button"
      className="btn-outline w-full sm:w-auto"
      disabled={download.isPending}
      onClick={() => download.mutate()}
      aria-busy={download.isPending}
    >
      {download.isPending ? (
        <RefreshCw className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      ) : (
        <Download className="h-4 w-4" aria-hidden="true" />
      )}
      {download.isPending ? "Preparing PDF…" : "Download receipt"}
    </button>
  );
};

const HandoffCode = ({ orderId }) => {
  // * Current time for the handoff countdown.
  const [now, setNow] = useState(Date.now());
  // * Handoff code request.
  const codeMutation = useMutation({
    mutationFn: async () =>
      (
        await api.get(`/orders/${orderId}/handoff-code`, {
          skipGlobalErrorToast: true,
        })
      ).data.data,
  });
  // * Handoff code validity.
  const expiresAt = codeMutation.data?.expiresAt
    ? new Date(codeMutation.data.expiresAt).getTime()
    : null;
  const expired = Boolean(expiresAt) && expiresAt <= now;

  // ! Refresh handoff code validity when its deadline arrives.
  useEffect(() => {
    if (!expiresAt || expired) return undefined;
    const timeout = window.setTimeout(
      () => setNow(Date.now()),
      Math.min(expiresAt - Date.now() + 250, 2_147_483_647),
    );
    return () => window.clearTimeout(timeout);
  }, [expired, expiresAt]);

  if (codeMutation.data && !expired) {
    return (
      <div className="rounded-xl border border-primary/20 bg-accent-soft p-3 text-left">
        <p className="text-xs font-semibold text-primary">Handoff code</p>
        <p className="mt-1 font-heading text-2xl font-bold tracking-[0.24em] text-text">
          {codeMutation.data.code}
        </p>
        <p className="mt-1 text-xs leading-5 text-text-secondary">
          Share this code with pickup staff or the courier only when your order is ready for
          immediate handover and any outstanding payment has been confirmed.
        </p>
        <p className="mt-1 text-xs text-text-secondary">
          Expires {new Date(codeMutation.data.expiresAt).toLocaleString("en-NG")}.
        </p>
        <button
          type="button"
          onClick={() => {
            setNow(Date.now());
            codeMutation.mutate();
          }}
          disabled={codeMutation.isPending}
          className="mt-2 text-xs font-semibold text-primary underline"
        >
          Refresh code
        </button>
      </div>
    );
  }

  // * Error message.
  const errorMessage = expired
    ? "This handoff code has expired. Ask the courier or pickup staff to issue a new one."
    : codeMutation.error?.response?.data?.message;

  return (
    <div className="space-y-3">
      {errorMessage ? (
        <div
          className="flex items-start gap-2 rounded-xl border border-border bg-background-soft p-3 text-xs leading-5 text-text-secondary"
          role="status"
        >
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      ) : null}
      <button
        type="button"
        onClick={() => {
          setNow(Date.now());
          codeMutation.mutate();
        }}
        disabled={codeMutation.isPending}
        aria-busy={codeMutation.isPending}
        className="btn-outline inline-flex min-h-10 items-center gap-2 px-3 text-sm font-semibold"
      >
        {expired || codeMutation.isError ? (
          <RefreshCw
            className={`h-4 w-4 ${codeMutation.isPending ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
        ) : (
          <KeyRound className="h-4 w-4" aria-hidden="true" />
        )}
        {codeMutation.isPending
          ? "Checking for a new code"
          : expired || codeMutation.isError
            ? "Check for new code"
            : "Show handoff code"}
      </button>
    </div>
  );
};

const AccountOrdersPage = () => {
  // * Order owner and URL filters.
  const userId = useAppSelector((state) => state.auth.user?._id);
  const [searchParams, setSearchParams] = useSearchParams();
  // * Active order status filter.
  const filter = searchParams.get("status") || "all";
  // * Order search and expanded cards.
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState({});
  // * Live account order query.
  const {
    data: ordersData,
    isPending,
    isError,
    refetch,
    isFetching,
  } = useAccountOrders(userId, { live: true });
  // * Number of orders shown.
  const [visibleCount, setVisibleCount] = useState(8);

  // * Orders.
  const orders = ordersData?.data || [];
  // ---

  // ? Match order status.
  const matches = (o, value) =>
    value === "all" ||
    (value === "active"
      ? ACTIVE_ORDER_STATUSES.includes(o.status)
      : value === "completed"
        ? COMPLETED_ORDER_STATUSES.includes(o.status)
        : value === "closed"
          ? CLOSED_ORDER_STATUSES.includes(o.status)
          : o.status === value);
  // * Search results, requested order visibility and review dialog target.
  const filtered = orders.filter(
    (o) =>
      matches(o, filter) &&
      `${o.orderNumber} ${(o.items || []).map((item) => item.name).join(" ")}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const targetIndex = filtered.findIndex((o) => o._id === searchParams.get("order"));
  const displayed = filtered.slice(0, Math.max(visibleCount, targetIndex + 1));
  const reviewOrderId = searchParams.get("action") === "review" ? searchParams.get("order") : null;

  // ---

  // ? Update order status filter.
  const setFilter = (value) => {
    setVisibleCount(8);
    const next = new URLSearchParams(searchParams);
    next.delete("order");
    next.delete("action");
    if (value === "all") next.delete("status");
    else next.set("status", value);
    setSearchParams(next, { replace: true });
  };

  // ? Close review.
  const closeReview = useCallback(() => {
    const next = new URLSearchParams(searchParams);
    next.delete("action");
    next.delete("order");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  // ? Open review.
  const openReview = (orderId) => {
    const next = new URLSearchParams(searchParams);
    next.set("order", orderId);
    next.set("action", "review");
    setSearchParams(next);
  };

  // ! Scroll to the requested order after loading.
  useEffect(() => {
    const orderId = searchParams.get("order");
    if (!orderId || searchParams.get("action") === "review" || isPending) return;
    document.getElementById(`order-${orderId}`)?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "center",
    });
  }, [isPending, searchParams, targetIndex]);

  return (
    <AccountShell>
      {/* Order history heading */}
      <AccountPageHeader
        icon={Package}
        title="My orders"
        description="Track your purchases, check collection codes and review completed orders."
        actions={
          <button
            type="button"
            disabled={isFetching}
            onClick={() => refetch()}
            className="btn-outline"
          >
            <RefreshCw
              className={`h-4 w-4 ${isFetching ? "animate-spin motion-reduce:animate-none" : ""}`}
              aria-hidden="true"
            />{" "}
            Refresh
          </button>
        }
      />
      {/* Order search and filters */}
      <div className="account-card mb-5 p-4!">
        <label className="relative block">
          <span className="sr-only">Search orders</span>
          <Search
            className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary"
            aria-hidden="true"
          />
          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setVisibleCount(8);
            }}
            placeholder="Search by order number or product"
            className="account-field pl-10"
          />
        </label>
        <p className="mt-3 text-xs text-text-secondary">
          {isPending ? (
            <span className="nr-skeleton h-4 w-28" role="status" aria-label="Loading order count" />
          ) : isError ? (
            "Order count unavailable"
          ) : (
            `${filtered.length} of ${orders.length} orders`
          )}
        </p>
        {/* Filter bar */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {ORDER_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={filter === f.value}
              onClick={() => setFilter(f.value)}
              className={`whitespace-nowrap px-4 py-2 rounded-full text-sm font-medium border transition-colors ${
                filter === f.value
                  ? "bg-primary text-on-accent border-primary"
                  : "bg-background border-border text-text-secondary nr-hover-border nr-hover-text"
              }`}
            >
              {f.label}
              {f.value !== "all" && (
                <span className="ml-1.5 text-xs opacity-70">
                  ({orders.filter((o) => matches(o, f.value)).length})
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
      {/* Orders list */}
      {isPending ? (
        <div className="space-y-4">
          {ORDER_SKELETON_ITEMS.map((i) => (
            <div
              key={i}
              className="nr-skeleton block h-32 w-full rounded-xl border border-border-soft"
            />
          ))}
        </div>
      ) : isError ? (
        <div role="alert" className="account-card text-center">
          <CircleAlert className="mx-auto h-8 w-8 text-primary" aria-hidden="true" />
          <h2 className="mt-3 font-heading text-lg font-bold">Orders could not be loaded</h2>
          <p className="mt-2 text-sm text-text-secondary">
            Please try again to view your order history.
          </p>
          <button type="button" onClick={() => refetch()} className="btn-outline mt-4">
            Try again
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center px-5 py-14 bg-background rounded-card border border-border-soft shadow-sm">
          <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-accent-soft flex items-center justify-center">
            <Package className="w-7 h-7 text-primary" />
          </div>
          <h3 className="font-heading text-lg font-semibold text-text">No orders found</h3>
          <p className="text-text-secondary text-sm mt-1 max-w-sm mx-auto">
            {orders.length === 0
              ? "You haven’t placed any orders yet."
              : "No orders match these filters."}
          </p>
          {orders.length ? (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setFilter("all");
              }}
              className="btn-outline mt-4"
            >
              Clear filters
            </button>
          ) : (
            <Link to="/shop" className="btn-primary mt-4">
              Explore the shop
            </Link>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {displayed.map((o) => (
            <div
              key={o._id}
              id={`order-${o._id}`}
              className="group scroll-mt-24 rounded-card border border-border-soft bg-background p-4 shadow-sm transition-[border-color,box-shadow] nr-hover-border nr-hover-elevation sm:p-5"
            >
              {/* Order metadata */}
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3 rounded-xl bg-background-soft p-4">
                <div>
                  <div className="font-heading font-bold text-text text-base">{o.orderNumber}</div>
                  <div className="text-xs text-text-secondary mt-0.5">
                    Ordered{" "}
                    {new Date(o.createdAt).toLocaleDateString("en-NG", {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                    })}
                  </div>
                </div>
                <span
                  className={`text-xs font-medium px-2.5 py-1 rounded-full ${
                    STATUS_MAP[o.status]?.cls || "bg-background text-text-secondary"
                  }`}
                >
                  {STATUS_MAP[o.status]?.label || o.status}
                </span>
              </div>

              {/* Purchased items */}
              <div className="space-y-2 mb-4">
                {o.items.slice(0, expanded[o._id] ? o.items.length : 3).map((item, i) => (
                  <div key={i} className="flex items-center gap-3 text-sm">
                    <div className="w-8 h-8 rounded bg-accent-soft flex items-center justify-center text-xs font-medium text-text-secondary border border-border-soft">
                      {item.quantity}×
                    </div>
                    <span className="text-text truncate">{item.name}</span>
                    <span className="text-xs text-text-secondary ml-auto">
                      {formatNaira(item.price * item.quantity)}
                    </span>
                  </div>
                ))}
                {o.items.length > 3 && (
                  <button
                    type="button"
                    aria-expanded={Boolean(expanded[o._id])}
                    onClick={() => setExpanded((prev) => ({ ...prev, [o._id]: !prev[o._id] }))}
                    className="flex min-h-9 items-center gap-1 text-xs font-semibold text-primary hover:underline nr-focus"
                  >
                    {expanded[o._id] ? "Show fewer items" : `Show all ${o.items.length} products`}
                    <ChevronDown
                      className={`h-4 w-4 ${expanded[o._id] ? "rotate-180" : ""}`}
                      aria-hidden="true"
                    />
                  </button>
                )}
              </div>

              {/* Order totals and actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-soft pt-4">
                <div>
                  <div className="font-heading text-xl font-bold text-primary">
                    {formatNaira(o.total)}
                  </div>
                  <div className="text-xs text-text-secondary capitalize">
                    {o.deliveryMethod === "pickup" ? "Pickup" : "Delivery"}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs text-text-secondary">
                    {o.items.reduce((sum, item) => sum + item.quantity, 0)} items
                  </span>
                  {COMPLETED_ORDER_STATUSES.includes(o.status) &&
                    o.hasReviewableProducts === true && (
                      <button
                        type="button"
                        onClick={() => openReview(o._id)}
                        className="btn-outline"
                      >
                        <Star className="h-4 w-4" aria-hidden="true" />
                        Review products
                      </button>
                    )}
                </div>
              </div>
              {/* Payment status */}
              <OrderPaymentStatus order={o} onRefresh={refetch} />
              {o.hasReceipt === true && (
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border-soft pt-4">
                  {/* Receipt actions */}
                  <a
                    className="btn-outline w-full sm:w-auto"
                    href={`/api/v1/orders/${o._id}/receipt`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ReceiptText className="h-4 w-4" aria-hidden="true" /> View receipt
                  </a>
                  <ReceiptDownloadButton order={o} />
                  <span className="text-xs text-text-secondary">PDF receipt for your records.</span>
                </div>
              )}
              {(o.status === "on_the_way" &&
                o.deliveryMethod === "own" &&
                !o.paymentReviewRequired &&
                DELIVERY_HANDOFF_PAYMENT_METHODS.includes(o.paymentMethod)) ||
              (o.status === "ready_for_pickup" &&
                o.deliveryMethod === "pickup" &&
                !o.paymentReviewRequired) ? (
                <div className="mt-4 border-t border-border-soft pt-4">
                  {/* Handoff verification */}
                  <HandoffCode
                    key={`${o._id}-${o.handoffOtpGeneratedAt || "initial"}`}
                    orderId={o._id}
                  />
                </div>
              ) : null}
            </div>
          ))}
          {displayed.length < filtered.length && (
            <div className="flex justify-center pt-3">
              <button
                type="button"
                onClick={() => setVisibleCount((count) => Math.max(count, displayed.length) + 8)}
                className="btn-outline"
              >
                Show more orders ({filtered.length - displayed.length} remaining)
              </button>
            </div>
          )}
        </div>
      )}
      {/* Review dialog */}
      <AccountOrderReviewModal orderId={reviewOrderId} onClose={closeReview} />
    </AccountShell>
  );
};

export default AccountOrdersPage;
