import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { CreditCard, Download, RefreshCw, ShieldCheck } from "lucide-react";
import api from "../../services/api";
import { formatNaira } from "../../utils/formatMoney";
import { toast } from "sonner";

export const paymentLabel = (order) => {
  if (
    order.paymentReviewRequired ||
    (order.status === "cancelled" && order.paymentStatus === "paid")
  )
    return {
      label: "Payment under review",
      message: "We are checking your payment. Please do not pay again.",
      tone: "warning",
    };
  if (order.paymentStatus === "refunded") return { label: "Refunded", tone: "neutral" };
  if (["paid", "collected", "reconciled"].includes(order.paymentStatus))
    return { label: "Payment received", tone: "success" };
  if (order.status === "cancelled") return { label: "Not paid", tone: "neutral" };
  if (order.paymentMethod !== "paystack")
    return {
      label: order.paymentMethod === "pay_at_pickup" ? "Pay at pickup" : "Pay on delivery",
      tone: "neutral",
    };
  if (order.paymentStatus === "failed")
    return {
      label: "Payment not completed",
      message: "Check payment status before starting another payment.",
      tone: "warning",
    };
  return {
    label: "Awaiting payment confirmation",
    message: "If you already paid, check the payment status. Do not pay twice.",
    tone: "warning",
  };
};

export default function OrderPaymentStatus({ order, onRefresh }) {
  // * Page navigation.
  const navigate = useNavigate();
  // * Display state.
  const info = paymentLabel(order);
  // * Payment verification mutation, Payment initialization mutation.
  const check = useMutation({
    mutationFn: async () =>
      (await api.post(`/payments/orders/${order._id}/check`, {}, { skipGlobalErrorToast: true }))
        .data.data,
    onSuccess: async (data) => {
      await onRefresh?.();
      toast.info(
        data.status === "success"
          ? "Payment confirmed."
          : data.status === "review"
            ? "Payment requires review. Do not pay again."
            : "Payment status checked.",
      );
    },
    onError: () => toast.error("Payment could not be checked. Please try again later."),
  });
  const resume = useMutation({
    mutationFn: async () =>
      (
        await api.post(
          "/payments/initialize",
          { orderId: order._id, callbackUrl: `${window.location.origin}/checkout/result` },
          { skipGlobalErrorToast: true },
        )
      ).data.data,
    onSuccess: (data) => {
      if (data.status === "checkout" && data.authorization_url) {
        let previous;
        try {
          previous = JSON.parse(sessionStorage.getItem("nriju:pending-payment") || "null");
        } catch {}
        sessionStorage.setItem(
          "nriju:pending-payment",
          JSON.stringify({
            ...(previous?.orderId === order._id ? previous : { clearCart: false }),
            orderId: order._id,
            reference: data.reference,
            createdAt: Date.now(),
          }),
        );
        window.location.assign(data.authorization_url);
      } else {
        onRefresh?.();
        navigate(`/checkout/result?order=${order._id}`, { replace: false });
      }
    },
    onError: (error) => {
      onRefresh?.();
      toast.error(
        error?.response?.data?.message || "Payment could not be started. Check its status first.",
      );
    },
  });
  // * Payment state, retry eligibility and status presentation.
  const busy = check.isPending || resume.isPending;
  const online = order.paymentMethod === "paystack";
  const closed = ["cancelled", "refunded"].includes(order.status);
  const active = online && !closed && !["paid", "refunded"].includes(order.paymentStatus);
  const canResume =
    active &&
    !order.paymentReviewRequired &&
    order.status === "pending" &&
    order.paymentExpiresAt &&
    new Date(order.paymentExpiresAt).getTime() > Date.now();
  const style =
    info.tone === "success"
      ? "text-emerald-700 bg-emerald-50"
      : info.tone === "warning"
        ? "text-amber-800 bg-amber-50"
        : "text-text-secondary bg-background-soft";
  return (
    <div className="mt-4 rounded-xl border border-border bg-background p-3 sm:p-4">
      {/* Payment status and amount */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
          Payment status
        </span>
        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${style}`}>
          {info.label}
        </span>
      </div>
      {/* Refund history is separate from the original payment receipt. */}
      {order.refunds?.length > 0 && (
        <div className="mt-3 space-y-2 border-t border-border pt-3">
          <h3 className="text-sm font-semibold">Refunds</h3>
          {order.refunds.map((refund) => (
            <div key={refund.reference} className="rounded-xl bg-background-soft p-3 text-sm">
              <div className="flex flex-wrap justify-between gap-2 font-semibold">
                <span>{formatNaira(refund.amount)}</span>
                <span className="capitalize">
                  {refund.state === "authorized"
                    ? "Awaiting submission"
                    : refund.state.replaceAll("-", " ")}
                </span>
              </div>
              <p className="mt-1 text-xs text-text-secondary break-all">
                {refund.reference}
                {refund.domain === "test" ? " (test mode)" : ""}
              </p>
              {refund.state === "processed" && (
                <>
                  <p className="mt-1 text-xs text-text-secondary">
                    Paystack has processed the refund. Your bank may take additional time to credit
                    your account.
                  </p>
                  {/* Owner-only PDF confirmation */}
                  <a
                    href={`/api/v1/orders/${order._id}/refunds/${encodeURIComponent(refund.reference)}/confirmation`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-outline btn-compact mt-3"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" /> Download refund confirmation
                  </a>
                </>
              )}
            </div>
          ))}
        </div>
      )}
      {info.message && <p className="mt-2 text-sm text-text-secondary">{info.message}</p>}
      {online &&
        (active ||
          order.paymentReviewRequired ||
          (closed && order.paymentStatus !== "refunded")) && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-outline"
              disabled={busy}
              onClick={() => check.mutate()}
            >
              <RefreshCw className={`h-4 w-4 ${check.isPending ? "animate-spin" : ""}`} />
              {check.isPending ? "Checking…" : "Check payment status"}
            </button>
            {canResume && (
              <button
                type="button"
                className="btn-primary"
                disabled={busy}
                onClick={() => resume.mutate()}
              >
                <CreditCard className="h-4 w-4" />
                {resume.isPending ? "Checking payment…" : "Continue payment"}
              </button>
            )}
          </div>
        )}
      {order.paymentReviewRequired && (
        <p className="mt-2 flex items-start gap-2 text-xs text-text-secondary">
          <ShieldCheck className="h-4 w-4 shrink-0 text-primary" /> Contact the Help Centre if this
          persists.
        </p>
      )}
    </div>
  );
}
