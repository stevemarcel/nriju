import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import {
  CheckCircle2,
  CircleAlert,
  Clock3,
  CreditCard,
  Loader2,
  PackageCheck,
  ChevronRight,
  ShieldCheck,
  Ban,
  RefreshCw,
  ShoppingBag,
} from "lucide-react";
import { AccountPageHeader, AccountSection } from "../../components/account/AccountShell";
import OrderPaymentStatus from "../../components/account/OrderPaymentStatus";
import api from "../../services/api";
import { clearAll, getCartItemProductId } from "../../slices/cartSlice";
import { useAppDispatch, useAppSelector } from "../../store/store";
import { formatNaira } from "../../utils/formatMoney";

const RESULTS = {
  success: {
    title: "Payment confirmed",
    text: "Your payment has been verified. Your order is ready for fulfilment.",
    icon: CheckCircle2,
    tone: "success",
    tag: "Payment received",
  },
  offline: {
    title: "Your order is confirmed",
    text: "We will prepare your order. Payment will be collected at handoff.",
    icon: CheckCircle2,
    tone: "success",
    tag: "Order received",
  },
  pending: {
    title: "Awaiting payment confirmation",
    text: "We have not confirmed your payment yet. If you have already paid, do not make another payment.",
    icon: Clock3,
    tone: "warning",
    tag: "Awaiting payment",
  },
  review: {
    title: "Your payment is under review",
    text: "We need to check your transaction before confirming your order. Do not pay again. You can check the status from My orders.",
    icon: ShieldCheck,
    tone: "warning",
    tag: "Payment under review",
  },
  unavailable: {
    title: "We could not verify your payment",
    text: "Your payment may still have succeeded. Check its status again or contact support before making another payment.",
    icon: CircleAlert,
    tone: "warning",
    tag: "Verification unavailable",
  },
  failed: {
    title: "Payment was not completed",
    text: "Paystack has reported an unsuccessful payment. You can check or resume payment on the same order if it is still available.",
    icon: CircleAlert,
    tone: "error",
    tag: "Payment not completed",
  },
  cancelled: {
    title: "Your order was cancelled",
    text: "If you were charged, check the payment status or contact support. Do not pay again for this order.",
    icon: Ban,
    tone: "neutral",
    tag: "Order cancelled",
  },
  refunded: {
    title: "Order marked refunded",
    text: "See your order details for the latest information. A payment receipt records the original payment, not confirmation of a refund.",
    icon: CreditCard,
    tone: "neutral",
    tag: "Refunded",
  },
  missing: {
    title: "We could not find your checkout",
    text: "Open My orders to see your latest order and payment status.",
    icon: CircleAlert,
    tone: "neutral",
    tag: "Order not found",
  },
};
const TONES = {
  success: "bg-emerald-50 text-emerald-700",
  warning: "bg-amber-50 text-amber-800",
  error: "bg-error-soft text-error",
  neutral: "bg-background-soft text-text-secondary",
};
const getStored = () => {
  try {
    return JSON.parse(sessionStorage.getItem("nriju:pending-payment") || "null");
  } catch {
    return null;
  }
};
const label = (value) => String(value || "Not available").replaceAll("_", " ");
const CheckoutSuccessPage = () => {
  // * Cart, query cache and payment-return parameters.
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();
  const items = useAppSelector((state) => state.cart.items);
  const [params] = useSearchParams();
  // * Resolve the returned order or payment reference.
  const stored = getStored();
  const explicitOrder = params.get("order");
  const offline = params.get("mode") === "offline";
  const reference = offline
    ? null
    : params.get("reference") ||
      params.get("trxref") ||
      (!explicitOrder ? stored?.reference : null);
  const orderId = explicitOrder || (!reference && !offline ? stored?.orderId : null);
  // * Order and payment verification query.
  const verification = useQuery({
    queryKey: ["payment-result", reference, orderId, offline],
    enabled: Boolean(reference || orderId),
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      if (offline)
        return {
          order: (
            await api.get(`/orders/${encodeURIComponent(orderId)}`, { skipGlobalErrorToast: true })
          ).data.data,
        };
      return (
        await api.post(
          reference
            ? `/payments/verify/${encodeURIComponent(reference)}`
            : `/payments/orders/${encodeURIComponent(orderId)}/check`,
          {},
          { skipGlobalErrorToast: true },
        )
      ).data.data;
    },
  });
  // * Verification result and confirmation presentation.
  const order = verification.data?.order;
  const waiting = Boolean(reference || orderId) && verification.isPending;
  const status = waiting
    ? "loading"
    : !reference && !orderId
      ? "missing"
      : verification.isError
        ? "unavailable"
        : offline
          ? order?.status === "cancelled"
            ? "cancelled"
            : order?.status === "refunded"
              ? "refunded"
              : order &&
                  ["pay_on_delivery", "pay_at_pickup"].includes(order.paymentMethod) &&
                  order.status !== "pending"
                ? "offline"
                : "unavailable"
          : verification.data?.status || "unavailable";
  const info = RESULTS[status] || RESULTS.unavailable;
  const Icon = waiting ? Loader2 : info.icon;
  // ! Clear the cart only for the matching completed checkout.
  useEffect(() => {
    if (!["success", "offline"].includes(status) || !order?._id) return;
    const current = getStored();
    // Never clear a different cart merely because an old order was rechecked.
    const fingerprint = JSON.stringify(
      items.map((i) => [String(getCartItemProductId(i)), i.quantity]).sort(),
    );
    if (current?.orderId === order._id) {
      if (current.clearCart && current.cartFingerprint === fingerprint) dispatch(clearAll());
      sessionStorage.removeItem("nriju:pending-payment");
    }
    queryClient.invalidateQueries({ queryKey: ["orders", "mine"] });
  }, [status, order?._id, items, dispatch, queryClient]);
  return (
    <main className="min-h-screen bg-background-soft px-4 py-6 sm:py-10">
      <div className="mx-auto max-w-3xl space-y-5">
        {/* Navigation */}
        <div className="flex items-center justify-between gap-3">
          <Link to="/shop" aria-label="Nriju shop">
            <img
              src="/assets/logos/nriju-logo-full-colour.png"
              alt="Nriju"
              className="h-auto w-24 sm:w-28"
            />
          </Link>
          <Link to="/help" className="btn-outline">
            Need help? <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
        {/* Order confirmation heading */}
        <AccountPageHeader
          icon={PackageCheck}
          eyebrow="SECURE CHECKOUT"
          title="Order confirmation"
          description="Review your order and verified payment status."
        />
        {/* Payment confirmation result */}
        <div className="account-card space-y-5">
          <div className="flex items-start gap-4">
            <span
              className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${waiting ? "bg-accent-soft text-primary" : TONES[info.tone]}`}
            >
              <Icon className={`h-7 w-7 ${waiting ? "animate-spin" : ""}`} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                {waiting ? "Checking payment" : info.tag}
              </p>
              <h2 className="mt-1 font-heading text-2xl font-bold text-text">
                {waiting ? "Confirming your order" : info.title}
              </h2>
              <p className="mt-2 text-sm leading-6 text-text-secondary">
                {waiting ? "We are checking the latest status with Nriju." : info.text}
              </p>
            </div>
          </div>
          {order && (
            <AccountSection
              title="Order details"
              icon={ShoppingBag}
              description="Your saved order information."
            >
              {/* Order details */}
              <dl className="grid gap-4 sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-text-secondary">Order reference</dt>
                  <dd className="mt-1 font-semibold text-text">{order.orderNumber}</dd>
                </div>
                <div>
                  <dt className="text-xs text-text-secondary">Order total</dt>
                  <dd className="mt-1 font-heading text-xl font-bold text-primary">
                    {formatNaira(order.total)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-text-secondary">Fulfilment status</dt>
                  <dd className="mt-1 font-semibold capitalize text-text">{label(order.status)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-text-secondary">Delivery method</dt>
                  <dd className="mt-1 font-semibold text-text">
                    {order.deliveryMethod === "pickup"
                      ? "Store pickup"
                      : order.deliveryMethod === "own"
                        ? "Nriju own fleet"
                        : "Third-party delivery"}
                  </dd>
                </div>
              </dl>
              {/* Payment status */}
              <OrderPaymentStatus order={order} onRefresh={() => verification.refetch()} />
            </AccountSection>
          )}
          {status === "offline" && order?.paymentMethod === "pay_on_delivery" && (
            <p className="rounded-xl border border-border bg-background-soft p-4 text-sm leading-6 text-text-secondary">
              Share your handoff code only after receiving your order and completing payment. Your
              code appears in My orders when your courier starts the trip.
            </p>
          )}
          {/* Next actions */}
          <div className="flex flex-wrap gap-3 border-t border-border-soft pt-5">
            {!waiting && (
              <Link
                to={order ? `/account/orders?order=${order._id}` : "/account/orders"}
                className="btn-primary w-full sm:w-auto"
              >
                View your orders <ChevronRight className="h-4 w-4" />
              </Link>
            )}
            {!waiting &&
              ["unavailable", "pending", "review", "failed"].includes(status) &&
              !order && (
                <button
                  type="button"
                  className="btn-outline w-full sm:w-auto"
                  onClick={() => verification.refetch()}
                  disabled={verification.isFetching}
                >
                  <RefreshCw
                    className={`h-4 w-4 ${verification.isFetching ? "animate-spin" : ""}`}
                  />{" "}
                  Check payment status
                </button>
              )}
            {!waiting &&
              ["success", "offline", "cancelled", "refunded", "missing"].includes(status) && (
                <Link to="/shop" className="btn-outline w-full sm:w-auto">
                  Continue shopping
                </Link>
              )}
          </div>
        </div>
      </div>
    </main>
  );
};
export default CheckoutSuccessPage;
