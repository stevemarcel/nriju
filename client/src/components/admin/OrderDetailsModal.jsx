import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Clock,
  Save,
  Check,
  Package,
  MapPin,
  CreditCard,
  User,
  ClipboardList,
  Truck,
  BadgeCheck,
} from "lucide-react";
import { toast } from "sonner";
import Dropdown from "../ui/Dropdown";
import { ConfirmModal } from "../ui/ConfirmModal";
import api from "../../services/api";
import usePageScrollLock from "../../hooks/usePageScrollLock";
import {
  ADMIN_FIELD_CLASS,
  ADMIN_PRIMARY_BUTTON_CLASS,
  ADMIN_SECONDARY_BUTTON_CLASS,
  AdminModalHeader,
} from "./AdminModalPrimitives";
import { formatNaira, toKobo } from "../../utils/formatMoney";

const OrderDetailsModal = ({ order, statusOptions, onClose, onUpdated }) => {
  // * Lock page scroll when modal is open
  usePageScrollLock(Boolean(order));

  // * Current order status (local copy for editing)
  const [status, setStatus] = useState(order.status);

  // * Tracking code for shipment (local editable copy)
  const [trackingCode, setTrackingCode] = useState(order.trackingCode || "");
  const [logisticsProvider, setLogisticsProvider] = useState(order.logisticsProvider || "");
  const [deliveryEvidence, setDeliveryEvidence] = useState(order.deliveryEvidence || "");
  const external = order.deliveryMethod === "thirdparty";
  const externalEditable =
    external && !["delivered", "picked_up", "cancelled", "refunded"].includes(order.status);
  const [courierId, setCourierId] = useState(order.assignedCourier?._id || "");
  const actions = order.fulfilmentActions || {};
  const canAssign = actions.canAssignCourier === true;
  const deliveryLabel =
    { own: "Nriju own fleet", thirdparty: "Third-party delivery", pickup: "Store pickup" }[
      order.deliveryMethod
    ] || "Unknown fulfilment method";
  const [pickupPayment, setPickupPayment] = useState({
    otp: "",
    method: "cash",
    amount: String(order.total / 100),
    reference: "",
  });

  // * Controls visibility of confirmation modal
  const [confirmOpen, setConfirmOpen] = useState(false);

  // * Mutation for updating order status via API
  const updateMutation = useMutation({
    mutationFn: (updates) => api.patch(`/orders/${order._id}/status`, updates),
    onSuccess: onUpdated,
    onError: (error) =>
      toast.error(error?.response?.data?.message || "Could not update the order."),
  });
  const couriersQuery = useQuery({
    queryKey: ["admin", "couriers"],
    queryFn: async () =>
      (
        await api.get("/admin/users", { params: { role: "courier", isActive: true, limit: 100 } })
      ).data.data?.filter((courier) => courier.isVerified) || [],
    enabled: canAssign,
  });
  const assignMutation = useMutation({
    mutationFn: () => api.patch(`/orders/${order._id}/assign-courier`, { courierId }),
    onSuccess: () => {
      toast.success("Courier assigned.");
      onUpdated();
    },
    onError: (error) => toast.error(error?.response?.data?.message || "Could not assign courier."),
  });
  const reissuePickupMutation = useMutation({
    mutationFn: () =>
      api.post(
        `/pickup/orders/${order._id}/handoff-code/reissue`,
        {},
        { skipGlobalErrorToast: true },
      ),
    onSuccess: () => {
      toast.success("New pickup code issued.");
      onUpdated();
    },
    onError: (error) =>
      toast.error(error?.response?.data?.message || "Could not reissue pickup code."),
  });
  const reconcileMutation = useMutation({
    mutationFn: () => api.patch(`/orders/${order._id}/reconcile`),
    onSuccess: () => {
      toast.success("Collection reconciled.");
      onUpdated();
    },
    onError: (error) =>
      toast.error(error?.response?.data?.message || "Could not reconcile collection."),
  });
  const pickupMutation = useMutation({
    mutationFn: () =>
      api.post(`/orders/${order._id}/confirm-pickup`, {
        ...pickupPayment,
        amount: toKobo(pickupPayment.amount),
      }),
    onSuccess: () => {
      toast.success("Pickup handoff confirmed.");
      onUpdated();
    },
    onError: (error) => toast.error(error?.response?.data?.message || "Could not confirm pickup."),
  });

  // ? Triggers confirmation modal before saving status changes
  const handleSave = () => setConfirmOpen(true);

  // ? Confirms and persists the status update via API mutation
  const handleConfirm = () => {
    setConfirmOpen(false);
    updateMutation.mutate({
      status,
      ...(externalEditable
        ? {
            trackingCode,
            logisticsProvider,
            ...(status === "delivered" ? { deliveryEvidence } : {}),
          }
        : {}),
    });
  };

  // * Accessible title ID for modal dialog
  const titleId = "order-details-title";
  const availableStatusOptions = statusOptions.filter(
    (option) =>
      option.value === order.status || actions.allowedStatusTransitions?.includes(option.value),
  );
  const busy =
    updateMutation.isPending ||
    assignMutation.isPending ||
    pickupMutation.isPending ||
    reconcileMutation.isPending ||
    reissuePickupMutation.isPending;

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden overscroll-none bg-black/60 p-4 backdrop-blur-sm">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onKeyDown={(event) => {
            if (event.key === "Escape" && !updateMutation.isPending) onClose();
          }}
          className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-[20px] border border-border/60 bg-background text-text shadow-soft"
        >
          <AdminModalHeader
            icon={ClipboardList}
            eyebrow="Order details"
            title={`Order ${order.orderNumber}`}
            titleId={titleId}
            onClose={onClose}
            closeLabel="Close order details"
            closeDisabled={updateMutation.isPending}
          />
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-5">
            {/* Customer + Shipping row */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Customer info card */}
              <div className="bg-background-soft/70 rounded-[20px] p-5 border border-border/60">
                <div className="flex items-center gap-2 mb-4">
                  <User className="w-4 h-4 text-text-muted" />
                  <h3 className="font-heading font-semibold text-text">Customer Information</h3>
                </div>
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center shrink-0 overflow-hidden">
                    {order.user?.profileImage || order.user?.avatar ? (
                      <img
                        src={order.user.profileImage || order.user.avatar}
                        alt={order.user?.name || order.guestName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-sm font-semibold text-primary">
                        {(order.user?.name || order.guestName || "G").charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div>
                    <p className="font-medium text-text">
                      {order.user?.name || order.guestName || "Guest"}
                    </p>
                    <p className="text-xs text-text-muted mt-1">
                      Email: {order.user?.email || "N/A"}
                      <br />
                      Phone: {order.user?.phone || order.guestPhone || "N/A"}
                    </p>
                  </div>
                </div>
              </div>

              {/* Shipping card */}
              <div className="bg-background-soft/70 rounded-[20px] p-5 border border-border/60">
                <div className="flex items-center gap-2 mb-4">
                  <MapPin className="w-4 h-4 text-text-muted" />
                  <h3 className="font-heading font-semibold text-text">Shipping Address</h3>
                </div>
                <div className="text-sm text-text bg-background-soft/30 rounded-xl px-4 py-3 space-y-0.5">
                  <p>{order.shippingAddress?.name || "—"}</p>
                  <p className="text-text-muted">{order.shippingAddress?.line1 || "—"}</p>
                  <p className="text-text-muted">
                    {order.shippingAddress?.city || "—"}, {order.shippingAddress?.state || ""}
                  </p>
                  <p className="text-text-muted">{order.shippingAddress?.country || "—"}</p>
                </div>
              </div>
            </div>

            {order.deliveryMethod === "own" ? (
              <div className="bg-background-soft/70 rounded-[20px] p-5 border border-border/60">
                <div className="flex items-center gap-2 mb-4">
                  <Truck className="w-4 h-4 text-text-muted" />
                  <h3 className="font-heading font-semibold text-text">Courier assignment</h3>
                </div>
                <p className="mb-3 text-sm text-text-secondary">
                  {order.assignedCourier?.name
                    ? `Assigned to ${order.assignedCourier.name}`
                    : "No courier assigned yet."}
                </p>
                {!canAssign ? (
                  <p className="text-xs text-text-secondary">
                    Assignment is available before dispatch, after payment is eligible.
                  </p>
                ) : couriersQuery.isPending ? (
                  <p role="status" className="text-sm text-text-secondary">
                    Loading couriers…
                  </p>
                ) : couriersQuery.isError ? (
                  <p role="alert" className="text-sm text-error">
                    Could not load couriers.{" "}
                    <button
                      type="button"
                      className="underline"
                      onClick={() => couriersQuery.refetch()}
                    >
                      Retry
                    </button>
                  </p>
                ) : !couriersQuery.data?.length ? (
                  <p className="text-sm text-text-secondary">
                    No active, email-verified couriers found. Activate and verify a courier in Users
                    first.
                  </p>
                ) : (
                  <>
                    <Dropdown
                      trigger={
                        <>
                          <Truck className="mr-2 h-4 w-4 text-text-muted" />
                          <span className="flex-1 text-left">
                            {couriersQuery.data?.find((courier) => courier._id === courierId)
                              ?.name || "Choose a courier"}
                          </span>
                        </>
                      }
                      color="muted"
                      fullWidth
                      ariaLabel="Choose courier"
                    >
                      {couriersQuery.data?.map((courier) => (
                        <button
                          key={courier._id}
                          type="button"
                          onClick={() => setCourierId(courier._id)}
                          className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-background ${courierId === courier._id ? "bg-primary/5 font-semibold text-primary" : "text-text"}`}
                        >
                          <span className="flex-1">
                            <span className="block">{courier.name}</span>
                            <span className="text-xs text-text-muted">
                              {courier.phone || courier.email}
                            </span>
                          </span>
                          {courierId === courier._id ? <Check className="h-4 w-4" /> : null}
                        </button>
                      ))}
                    </Dropdown>
                    <button
                      type="button"
                      onClick={() => assignMutation.mutate()}
                      disabled={
                        busy ||
                        !couriersQuery.data?.some((courier) => courier._id === courierId) ||
                        courierId === order.assignedCourier?._id
                      }
                      className={`${ADMIN_SECONDARY_BUTTON_CLASS} mt-3`}
                    >
                      <Truck className="h-4 w-4" />{" "}
                      {assignMutation.isPending
                        ? "Assigning..."
                        : order.assignedCourier
                          ? "Reassign courier"
                          : "Assign courier"}
                    </button>
                  </>
                )}
                {order.status === "ready_for_delivery" && (
                  <p className="mt-3 text-xs font-medium text-primary">
                    {order.assignedCourier
                      ? "Assigned courier can start delivery from the Courier Portal."
                      : "Assign a courier to dispatch this packed order."}
                  </p>
                )}
              </div>
            ) : null}

            {/* Status & tracking card */}
            <div className="bg-background-soft/70 rounded-[20px] p-5 border border-border/60">
              <div className="flex items-center gap-2 mb-4">
                <Clock className="w-4 h-4 text-text-muted" />
                <h3 className="font-heading font-semibold text-text">Status & Tracking</h3>
              </div>
              <div className="space-y-4">
                <div className="rounded-xl border border-border bg-background p-3 text-sm">
                  <p className="font-semibold text-text">{deliveryLabel}</p>
                  <p className="mt-1 text-xs text-text-secondary">
                    {order.deliveryMethod === "own"
                      ? "Mark packed orders Ready for delivery. The assigned courier starts delivery and verifies handoff."
                      : order.deliveryMethod === "pickup"
                        ? "Mark packed orders Ready for pickup. Pickup staff verify the collection code."
                        : "Mark packed orders Ready for delivery, then record dispatch and delivery."}
                  </p>
                  {actions.canRepairDeliveryStatus && (
                    <p role="alert" className="mt-2 text-xs font-semibold text-primary">
                      This delivery was previously marked Ready for pickup. Select Ready for
                      delivery to correct it and invalidate the old pickup code.
                    </p>
                  )}
                  {order.paymentReviewRequired && (
                    <p role="alert" className="mt-2 text-xs font-semibold text-error">
                      Resolve the payment review before proceeding with fulfilment.
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-text-muted mb-2">Status</label>
                  <Dropdown
                    trigger={
                      <>
                        <div className="mr-2">
                          {(() => {
                            const current = availableStatusOptions.find((s) => s.value === status);
                            const Icon = current?.Icon || Package;
                            return <Icon className="w-4 h-4 text-text-muted" />;
                          })()}
                        </div>
                        <span className="flex-1 text-left whitespace-nowrap">
                          {availableStatusOptions.find((s) => s.value === status)?.label ||
                            "Select Status"}
                        </span>
                      </>
                    }
                    color="muted"
                    fullWidth
                    ariaLabel="Select order status"
                    triggerClassName="min-h-10 rounded-xl focus-visible:border-primary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
                    menuClassName="sm:w-full"
                  >
                    {availableStatusOptions
                      .filter((s) => s.value)
                      .map((s) => (
                        <button
                          key={s.value}
                          onClick={() => setStatus(s.value)}
                          className={`w-full text-left px-4 py-2.5 text-sm flex items-center gap-3 hover:bg-background transition-colors ${
                            status === s.value
                              ? "text-primary font-semibold bg-primary/5"
                              : "text-text"
                          }`}
                        >
                          <s.Icon className={`w-3 h-3 ${s.color}`} />
                          <span className="flex-1">{s.label}</span>
                          {status === s.value && <Check className="w-3.5 h-3.5" />}
                        </button>
                      ))}
                  </Dropdown>
                  {!actions.allowedStatusTransitions?.length && (
                    <p className="mt-2 text-xs text-text-secondary">
                      No manual status changes are available at this stage.
                    </p>
                  )}
                </div>
                {external && (
                  <div className="space-y-3">
                    <label className="block text-xs font-medium text-text-muted">
                      Logistics provider
                      <input
                        type="text"
                        value={logisticsProvider}
                        onChange={(e) => setLogisticsProvider(e.target.value)}
                        disabled={!externalEditable}
                        maxLength={120}
                        className={ADMIN_FIELD_CLASS}
                        placeholder="External logistics partner"
                      />
                    </label>
                    <label className="block text-xs font-medium text-text-muted">
                      Tracking reference
                      <input
                        type="text"
                        value={trackingCode}
                        onChange={(e) => setTrackingCode(e.target.value)}
                        disabled={!externalEditable}
                        maxLength={200}
                        className={ADMIN_FIELD_CLASS}
                        placeholder="Shipment reference"
                      />
                    </label>
                    {(status === "delivered" || order.deliveryEvidence) && (
                      <label className="block text-xs font-medium text-text-muted">
                        Delivery confirmation evidence
                        <textarea
                          value={deliveryEvidence}
                          onChange={(e) => setDeliveryEvidence(e.target.value)}
                          disabled={!externalEditable}
                          maxLength={500}
                          className={ADMIN_FIELD_CLASS}
                          placeholder="Record the provider’s proof-of-delivery reference or confirmation details"
                        />
                        <span className="block mt-1 text-xs text-text-secondary">
                          Confirm the shipment with the provider before marking it delivered. Do not
                          enter sensitive customer information.
                        </span>
                      </label>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Order items card */}
            {order.status === "ready_for_pickup" &&
            order.deliveryMethod === "pickup" &&
            actions.canReissuePickupCode ? (
              <div className="bg-background-soft/70 rounded-[20px] p-5 border border-border/60">
                <div className="flex items-center gap-2 mb-4">
                  <CreditCard className="w-4 h-4 text-text-muted" />
                  <h3 className="font-heading font-semibold text-text">
                    {order.paymentMethod === "pay_at_pickup"
                      ? "Confirm pickup payment"
                      : "Verify pickup code"}
                  </h3>
                </div>
                <p className="mb-4 text-xs leading-5 text-text-muted">
                  {order.paymentMethod === "pay_at_pickup"
                    ? "Receive full payment and verify the customer’s code before collection."
                    : "Verify the customer’s six-digit code before handing over the prepaid order."}
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    aria-label="Handoff code"
                    inputMode="numeric"
                    maxLength="6"
                    placeholder="6-digit code"
                    value={pickupPayment.otp}
                    onChange={(event) =>
                      setPickupPayment((current) => ({
                        ...current,
                        otp: event.target.value.replace(/\D/g, ""),
                      }))
                    }
                    className={ADMIN_FIELD_CLASS}
                  />
                  {order.paymentMethod === "pay_at_pickup" && (
                    <>
                      <input
                        aria-label="Amount received in naira"
                        type="number"
                        min="0"
                        step="0.01"
                        value={pickupPayment.amount}
                        onChange={(event) =>
                          setPickupPayment((current) => ({
                            ...current,
                            amount: event.target.value,
                          }))
                        }
                        className={ADMIN_FIELD_CLASS}
                      />
                      <div className="flex gap-2 sm:col-span-2">
                        {["cash", "pos", "transfer"].map((method) => (
                          <button
                            key={method}
                            type="button"
                            aria-pressed={pickupPayment.method === method}
                            onClick={() => setPickupPayment((current) => ({ ...current, method }))}
                            className={`min-h-10 flex-1 rounded-button border text-sm font-semibold capitalize ${pickupPayment.method === method ? "border-primary bg-primary text-white" : "border-border bg-surface text-text"}`}
                          >
                            {method}
                          </button>
                        ))}
                      </div>
                      <input
                        aria-label="POS or transfer reference"
                        placeholder="Reference (required for POS/transfer)"
                        value={pickupPayment.reference}
                        onChange={(event) =>
                          setPickupPayment((current) => ({
                            ...current,
                            reference: event.target.value,
                          }))
                        }
                        className={`${ADMIN_FIELD_CLASS} sm:col-span-2`}
                      />
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => pickupMutation.mutate()}
                  disabled={busy || pickupPayment.otp.length !== 6}
                  className={`${ADMIN_PRIMARY_BUTTON_CLASS} mt-4`}
                >
                  <Check className="h-4 w-4" />
                  {pickupMutation.isPending
                    ? "Confirming..."
                    : order.paymentMethod === "pay_at_pickup"
                      ? "Confirm payment and pickup"
                      : "Verify and complete pickup"}
                </button>
                <button
                  type="button"
                  onClick={() => reissuePickupMutation.mutate()}
                  disabled={busy}
                  className={`${ADMIN_SECONDARY_BUTTON_CLASS} mt-4 ml-2`}
                >
                  {reissuePickupMutation.isPending
                    ? "Reissuing…"
                    : "Reissue expired or locked code"}
                </button>
              </div>
            ) : null}

            <div className="bg-background-soft/70 rounded-[20px] p-5 border border-border/60">
              <div className="flex items-center gap-2 mb-4">
                <Package className="w-4 h-4 text-text-muted" />
                <h3 className="font-heading font-semibold text-text">Order Items</h3>
              </div>
              <div className="divide-y divide-border/60">
                {order.items.map((item, i) => (
                  <div key={i} className="flex items-center gap-4 py-3">
                    {item.image ? (
                      <img
                        src={item.image}
                        alt={item.name}
                        className="w-16 h-16 rounded-xl object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-xl bg-surface flex items-center justify-center shrink-0 border border-border/60">
                        <Package className="w-8 h-8 text-text-muted" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <span className="font-medium text-text block">{item.name}</span>
                      <span className="text-xs text-text-muted">Qty: {item.quantity}</span>
                    </div>
                    <span className="font-heading font-semibold text-text whitespace-nowrap">
                      {formatNaira(item.price * item.quantity)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Order summary card */}
            <div className="bg-background-soft/70 rounded-[20px] p-5 border border-border/60">
              <div className="flex items-center gap-2 mb-4">
                <CreditCard className="w-4 h-4 text-text-muted" />
                <h3 className="font-heading font-semibold text-text">Order Summary</h3>
              </div>
              <div className="space-y-3 text-sm bg-background-soft/30 rounded-xl px-4 py-4">
                <div className="flex justify-between">
                  <span className="text-text-muted">Subtotal</span>
                  <span className="font-medium text-text">{formatNaira(order.subtotal)}</span>
                </div>
                {order.discount && order.discount > 0 && (
                  <div className="flex justify-between">
                    <span className="text-text-muted">Discount</span>
                    <span className="font-medium text-text">-{formatNaira(order.discount)}</span>
                  </div>
                )}
                {order.deliveryFee && order.deliveryFee > 0 && (
                  <div className="flex justify-between">
                    <span className="text-text-muted">Delivery</span>
                    <span className="font-medium text-text">{formatNaira(order.deliveryFee)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-text-muted">VAT</span>
                  <span className="font-medium text-text">{formatNaira(order.vatAmount || 0)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-text-muted">Payment status</span>
                  <span className="font-medium capitalize text-text">
                    {String(order.paymentStatus || "pending").replaceAll("_", " ")}
                  </span>
                </div>
                <div className="border-t border-border/60 pt-3 flex justify-between font-bold text-text">
                  <span>Total</span>
                  <span className="font-heading">{formatNaira(order.total)}</span>
                </div>
              </div>
            </div>
          </div>
          <div className="p-5 border-t border-border/60 flex justify-end gap-3">
            {order.reconciliationStatus === "pending" &&
            order.paymentStatus === "collected" &&
            !order.paymentReviewRequired &&
            ["delivered", "picked_up"].includes(order.status) ? (
              <button
                onClick={() => reconcileMutation.mutate()}
                disabled={reconcileMutation.isPending}
                className={ADMIN_SECONDARY_BUTTON_CLASS}
              >
                <BadgeCheck className="h-4 w-4" />{" "}
                {reconcileMutation.isPending ? "Reconciling..." : "Reconcile collection"}
              </button>
            ) : null}
            <button onClick={onClose} className={ADMIN_SECONDARY_BUTTON_CLASS}>
              Close
            </button>
            <button
              onClick={handleSave}
              disabled={
                busy ||
                (externalEditable &&
                  ["on_the_way", "delivered"].includes(status) &&
                  status !== order.status &&
                  (!trackingCode.trim() ||
                    !logisticsProvider.trim() ||
                    (status === "delivered" && !deliveryEvidence.trim()))) ||
                (status === order.status &&
                  (!externalEditable ||
                    (trackingCode.trim() === (order.trackingCode || "") &&
                      logisticsProvider.trim() === (order.logisticsProvider || ""))))
              }
              className={ADMIN_PRIMARY_BUTTON_CLASS}
            >
              <Save className="w-4 h-4" />
              {updateMutation.isPending ? "Saving..." : "Save status"}
            </button>
          </div>
        </div>
      </div>

      <ConfirmModal
        open={confirmOpen}
        title="Update order status?"
        description="This will save the new status and tracking code for this order."
        confirmLabel="Save status"
        variant="success"
        adminStyle
        onConfirm={handleConfirm}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
};

export default OrderDetailsModal;
