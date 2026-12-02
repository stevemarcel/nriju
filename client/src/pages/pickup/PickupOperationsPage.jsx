import { useEffect, useRef, useState } from "react";
import { useLocation, Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Info,
  MapPin,
  PackageCheck,
  Package,
  ClockAlert,
  CheckCircle,
  RefreshCw,
  Search,
  ChevronRight,
  Users,
  ScanLine,
  Check,
  ClipboardList,
  User,
  CreditCard,
} from "lucide-react";
import { toast } from "sonner";
import api from "../../services/api";
import { useAppSelector } from "../../store/store";
import { formatNaira, toKobo, toNaira } from "../../utils/formatMoney";
import { AdminModalHeader, AdminCircleCheckbox } from "../../components/admin/AdminModalPrimitives";
import { ConfirmModal } from "../../components/ui/ConfirmModal";
import Dropdown from "../../components/ui/Dropdown";
import usePageScrollLock from "../../hooks/usePageScrollLock";

// * Pickup overview cards.
const PICKUP_OVERVIEW_CARDS = [
  ["Ready with valid code", "ready", PackageCheck],
  ["Needs attention", "attention", ClockAlert],
  ["Collected today", "collectedToday", CheckCircle],
  ["Incoming", "incoming", Package],
];

const tabs = [
  ["ready", "Ready"],
  ["attention", "Needs attention"],
  ["incoming", "Incoming"],
  ["collectedToday", "Collected today"],
  ["collected", "Collected"],
  ["all", "All"],
];
const codeLabels = {
  valid: "Code valid",
  expired: "Code expired",
  locked: "Code locked",
  not_issued: "Code not issued",
  used: "Code used",
};
const dateLabel = (value) =>
  value
    ? new Date(value).toLocaleString("en-NG", {
        timeZone: "Africa/Lagos",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "-";
const errorText = (error) =>
  error?.response?.data?.message || "Something went wrong. Please try again.";
const statusLabel = (value) => value?.replaceAll("_", " ") || "-";

const PAYMENT_METHOD_OPTIONS = [
  { value: "cash", label: "Cash" },
  { value: "pos", label: "POS" },
  { value: "transfer", label: "Transfer" },
];

function PickupDialog({ order, mode, pending, error, onClose, onConfirm }) {
  // * Handoff code, payment details and physical collection confirmation.
  const [otp, setOtp] = useState("");
  const [method, setMethod] = useState("cash");
  const [amount, setAmount] = useState(String(toNaira(order.total)));
  const [reference, setReference] = useState("");
  const [handover, setHandover] = useState(false);
  // * Dialog element for native modal focus containment.
  const dialogRef = useRef(null);
  // * Handoff mode, dialog accessibility and collection eligibility.
  const offline = order.paymentMethod === "pay_at_pickup";
  const verifying = mode === "verify";
  const titleId = "pickup-dialog-title";
  const invalidPayment =
    offline && (toKobo(amount) !== order.total || (method !== "cash" && !reference.trim()));
  const submitDisabled = pending || !handover || otp.length !== 6 || invalidPayment;

  // * Lock page scrolling while the dialog is open.
  usePageScrollLock(true);

  // ! Keep native focus containment, Escape handling and the inert background.
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  // * Shared pickup dialog card classes.
  const card = "rounded-[20px] border border-border/60 bg-background-soft/70 p-4 sm:p-5";

  // ---

  // ? Submit form.
  const submit = (event) => {
    event.preventDefault();
    if (!verifying || submitDisabled) return;
    onConfirm({
      otp,
      ...(offline ? { method, amount: toKobo(amount), reference: reference.trim() } : {}),
    });
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl overflow-clip rounded-[20px] border border-border/60 bg-background p-0 text-text shadow-soft backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      <form
        onSubmit={submit}
        className="flex max-h-[calc(90dvh-2px)] min-h-0 flex-col overflow-clip"
      >
        {/* Pickup dialog heading */}
        <div className="shrink-0">
          <AdminModalHeader
            icon={verifying ? ScanLine : ClipboardList}
            eyebrow={`Order #${order.orderNumber}`}
            title={verifying ? "Verify pickup code" : "Pickup order details"}
            titleId={titleId}
            onClose={onClose}
            closeLabel="Close pickup modal"
            closeDisabled={pending}
          />
        </div>

        {/* Pickup order details */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-5">
          {/* Order metadata */}
          <div className="grid gap-3 md:grid-cols-2">
            <section className={card}>
              <h3 className="mb-3 flex items-center gap-2 font-heading font-semibold">
                <User className="h-4 w-4 text-text-muted" /> Customer information
              </h3>
              <p className="text-sm font-medium">{order.shippingAddress?.name || "Customer"}</p>
              <p className="mt-1 text-sm text-text-secondary">
                {order.shippingAddress?.phone || "Not provided"}
              </p>
            </section>
            <section className={card}>
              <h3 className="mb-3 flex items-center gap-2 font-heading font-semibold">
                <MapPin className="h-4 w-4 text-text-muted" /> Pickup location
              </h3>
              <p className="text-sm font-medium">
                {order.pickupLocation?.name || "Unassigned location"}
              </p>
              <p className="mt-1 text-sm text-text-secondary">
                {order.pickupLocation?.code || "-"}
              </p>
            </section>
            <section className={card}>
              <h3 className="mb-3 flex items-center gap-2 font-heading font-semibold">
                <CreditCard className="h-4 w-4 text-text-muted" /> Payment information
              </h3>
              <p className="font-heading font-bold">{formatNaira(order.total)}</p>
              <p className="mt-1 text-sm capitalize text-text-muted">
                {statusLabel(order.paymentStatus)}
              </p>
            </section>
            <section className={card}>
              <h3 className="mb-3 flex items-center gap-2 font-heading font-semibold">
                <ClockAlert className="h-4 w-4 text-text-muted" /> Pickup code
              </h3>
              <p className="text-sm font-medium">{codeLabels[order.codeStatus] || "-"}</p>
              <p className="mt-1 text-sm text-text-secondary">
                Expires: {dateLabel(order.handoffOtpExpiresAt)}
              </p>
            </section>
          </div>

          {/* Purchased items */}
          <section className={card}>
            <h3 className="mb-3 flex items-center gap-2 font-heading font-semibold">
              <Package className="h-4 w-4 text-text-muted" /> Order items
            </h3>
            <div className="divide-y divide-border/60">
              {order.items?.map((item, index) => (
                <div key={index} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="min-w-0 wrap-break-word">{item.name}</span>
                  <span className="shrink-0 text-text-muted">× {item.quantity}</span>
                </div>
              ))}
            </div>
          </section>

          {verifying && (
            <>
              <section className={card}>
                <label htmlFor="pickup-otp" className="admin-label">
                  Customer’s six-digit code
                </label>
                <input
                  id="pickup-otp"
                  autoFocus
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  className="admin-field tracking-widest"
                  value={otp}
                  onChange={(event) => setOtp(event.target.value.replace(/\D/g, ""))}
                  required
                />
              </section>

              {offline ? (
                <section className={`${card} space-y-3`}>
                  <h3 className="font-heading font-semibold">
                    Collect {formatNaira(order.total)} before handover
                  </h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="pickup-amount" className="admin-label">
                        Amount received (₦)
                      </label>
                      <input
                        id="pickup-amount"
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        value={amount}
                        onChange={(event) => setAmount(event.target.value)}
                        className="admin-field"
                      />
                    </div>
                    <div>
                      <label htmlFor="pickup-payment-method" className="admin-label">
                        Payment method
                      </label>
                      <Dropdown
                        trigger={
                          <span className="min-w-0 flex-1 truncate text-left">
                            {PAYMENT_METHOD_OPTIONS.find((option) => option.value === method)
                              ?.label || "Select payment method"}
                          </span>
                        }
                        color="muted"
                        fullWidth
                        direction="up"
                        portal={false}
                        triggerId="pickup-payment-method"
                        ariaLabel="Payment method"
                        disabled={pending}
                        triggerClassName="min-h-10 rounded-xl focus-visible:border-primary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
                        menuClassName="w-full"
                        menuRole="listbox"
                      >
                        {PAYMENT_METHOD_OPTIONS.map((option) => (
                          <button
                            key={option.value}
                            type="button"
                            role="option"
                            aria-selected={method === option.value}
                            disabled={pending}
                            onClick={() => setMethod(option.value)}
                            className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm transition-colors nr-hover-tint ${
                              method === option.value
                                ? "bg-primary/5 font-semibold text-primary"
                                : "text-text"
                            }`}
                          >
                            <span className="flex-1">{option.label}</span>

                            {method === option.value && <Check className="h-4 w-4 shrink-0" />}
                          </button>
                        ))}
                      </Dropdown>
                    </div>
                  </div>
                  {method !== "cash" && (
                    <div className="space-y-3">
                      <div>
                        <label htmlFor="pickup-reference" className="admin-label">
                          {method === "pos"
                            ? "POS transaction reference"
                            : "Transfer reference / Session ID"}

                          <span className="ml-1 text-error" aria-hidden="true">
                            *
                          </span>
                        </label>

                        <input
                          id="pickup-reference"
                          type="text"
                          value={reference}
                          required
                          maxLength={200}
                          autoComplete="off"
                          spellCheck={false}
                          disabled={pending}
                          aria-describedby="pickup-reference-hint pickup-payment-notice"
                          onChange={(event) => setReference(event.target.value)}
                          placeholder={
                            method === "pos"
                              ? "e.g. 631912048217"
                              : "Enter Session ID or transaction reference"
                          }
                          className="admin-field"
                        />

                        <p
                          id="pickup-reference-hint"
                          className="mt-2 text-xs leading-relaxed text-text-secondary"
                        >
                          {method === "pos"
                            ? "Enter the RRN or unique transaction reference from the approved POS receipt."
                            : "Enter the NIP Session ID or bank transaction reference for the confirmed payment."}
                        </p>
                      </div>

                      <div
                        id="pickup-payment-notice"
                        className="flex items-start gap-2.5 rounded-xl bg-primary/5 p-3"
                      >
                        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />

                        <p className="text-xs leading-relaxed text-text">
                          {method === "pos"
                            ? "Ensure the POS terminal confirms a successful payment before completing the pickup."
                            : "Confirm that the funds have been received in the designated Nriju bank account before completing the pickup. Do not rely solely on the customer's transfer receipt."}
                        </p>
                      </div>
                    </div>
                  )}
                </section>
              ) : (
                <p className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-sm text-emerald-600">
                  Payment already confirmed. Do not collect payment again.
                </p>
              )}

              <div className="relative">
                <AdminCircleCheckbox checked={handover} onChange={setHandover} disabled={pending}>
                  I have checked the items and customer, and the order is ready for immediate
                  handover
                  {offline ? " with full payment received" : ""}.
                </AdminCircleCheckbox>
              </div>
            </>
          )}
          {error && (
            <p role="alert" className="text-sm text-rose-600">
              {error}
            </p>
          )}
        </div>

        {/* Pickup confirmation actions */}
        <div className="flex shrink-0 flex-wrap justify-end gap-3 border-t border-border/60 p-5">
          <button type="button" className="btn-neutral" disabled={pending} onClick={onClose}>
            {verifying ? "Cancel" : "Close"}
          </button>
          {verifying && (
            <button type="submit" className="btn-primary" disabled={submitDisabled}>
              <ScanLine className="h-4 w-4" />
              {pending ? "Verifying…" : "Verify & complete pickup"}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}

export default function PickupOperationsPage({ admin = false }) {
  // * Route, signed-in staff member and query cache.
  const { pathname, search: urlSearch } = useLocation();
  const user = useAppSelector((state) => state.auth.user);
  const client = useQueryClient();
  // * URL parameters, initial location, requested tab, initial tab.
  const params = new URLSearchParams(urlSearch);
  const initialLocation = params.get("locationId");
  const requestedTab = params.get("tab");
  const initialTab = tabs.some(([value]) => value === requestedTab) ? requestedTab : "ready";
  // * Selected location, queue tab and search filters.
  const [selected, setSelected] = useState(initialLocation);
  const [tab, setTab] = useState(initialTab);
  const [search, setSearch] = useState("");
  // * Search input reference for restoring focus.
  const searchRef = useRef(null);
  // * Page, dialog, reissue, action error, show staff state.
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState(null);
  const [reissue, setReissue] = useState(null);
  const [actionError, setActionError] = useState("");
  const [showStaff, setShowStaff] = useState(false);
  // * Account- and role-scoped pickup query key.
  const scopeKey = ["pickup", user?._id, admin ? "admin" : "staff"];
  // * Locations query.
  const locationsQuery = useQuery({
    queryKey: [...scopeKey, "locations"],
    queryFn: async () => (await api.get("/pickup/locations")).data.data,
    staleTime: 0,
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
  });
  // * Locations.
  const locations = locationsQuery.data || [];
  // ! Null selects the default location; an empty string selects all authorized locations.
  const locationId =
    selected === "" && (admin || locations.length > 1)
      ? ""
      : locations.some((l) => l._id === selected)
        ? selected
        : admin
          ? ""
          : locations[0]?._id || "";
  const activeLocation = locations.find((l) => l._id === locationId);
  const locationOptions = [
    ...(admin || locations.length > 1
      ? [{ value: "", label: admin ? "All locations" : "All assigned locations" }]
      : []),
    ...locations.map((l) => ({
      value: l._id,
      label: `${l.name} · ${l.code}${l.isActive ? "" : " (Inactive)"}`,
    })),
  ];
  // ! Reset queue state when the pickup location changes.
  useEffect(() => {
    setDialog(null);
    setReissue(null);
    setPage(1);
  }, [locationId]);
  // ! Reset filters and dialogs when navigation changes.
  useEffect(() => {
    setTab(initialTab);
    setPage(1);
    setSearch("");
    setDialog(null);
    setReissue(null);
  }, [pathname, initialTab]);
  // ! Synchronize the selected pickup location with the URL.
  useEffect(() => {
    setSelected(initialLocation);
    setPage(1);
  }, [initialLocation]);
  // * Orders query.
  const ordersQuery = useQuery({
    queryKey: [...scopeKey, "orders", locationId, tab, page, search],
    queryFn: async () =>
      (
        await api.get("/pickup/orders", {
          params: { ...(locationId ? { locationId } : {}), tab, page, search },
        })
      ).data,
    enabled: locationsQuery.isSuccess && (admin || locations.length > 0),
    staleTime: 0,
    refetchInterval: 15000,
    refetchOnWindowFocus: true,
  });
  // ---

  // ? Refresh pickup and admin order queries after a queue operation.
  const refresh = () => {
    client.invalidateQueries({ queryKey: scopeKey });
    client.invalidateQueries({ queryKey: ["admin", "orders"] });
  };
  // * Confirm mutation, reissue mutation.
  const confirmMutation = useMutation({
    mutationFn: ({ id, payload }) =>
      api.post(`/pickup/orders/${id}/confirm`, payload, { skipGlobalErrorToast: true }),
    onSuccess: () => {
      toast.success("Pickup completed successfully.");
      setDialog(null);
      setActionError("");
    },
    onError: (e) => {
      setActionError(errorText(e));
      toast.error(errorText(e));
    },
    onSettled: refresh,
  });
  const reissueMutation = useMutation({
    mutationFn: (id) =>
      api.post(`/pickup/orders/${id}/handoff-code/reissue`, {}, { skipGlobalErrorToast: true }),
    onSuccess: () =>
      toast.success("New code issued. Ask the customer to view it in their account."),
    onError: (e) => toast.error(errorText(e)),
    onSettled: refresh,
  });
  // * Request progress.
  const busy = confirmMutation.isPending || reissueMutation.isPending;
  // ---

  // ? Choose tab.
  const chooseTab = (value) => {
    setTab(value);
    setPage(1);
  };
  // ? Handle stat click.
  const handleStatClick = (key) => {
    if (busy) return;
    if (!admin && locations.length > 1) setSelected("");
    setTab(key);
    setSearch("");
    setPage(1);
    setDialog(null);
    setReissue(null);
    setActionError("");
  };
  // * Orders, stats, pages.
  const orders = ordersQuery.data?.data || [];
  const stats = ordersQuery.data?.stats;
  const pages = Math.max(1, Math.ceil((ordersQuery.data?.meta?.total || 0) / 20));
  // ---

  // ? Open.
  const open = (order, mode) => {
    setActionError("");
    setDialog({ order, mode });
  };
  // * Has access.
  const hasAccess =
    locationsQuery.isSuccess && !locationsQuery.isError && (admin || locations.length > 0);
  return (
    <div className="space-y-6 text-text">
      {/* Pickup workspace heading */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">
            {admin ? "Admin · Fulfilment" : "Pickup staff"}
          </p>
          <h1 className="mt-1 font-heading text-3xl font-bold">Pickup operations</h1>
          <p className="mt-1 text-sm text-text-secondary">
            Manage customer collections and verify handoff codes by location.
          </p>
        </div>
        <button
          className="btn-neutral"
          onClick={() => {
            locationsQuery.refetch();
            if (hasAccess) ordersQuery.refetch();
          }}
        >
          <RefreshCw
            className={`mr-2 inline h-4 w-4 ${ordersQuery.isFetching ? "animate-spin" : ""}`}
          />
          Refresh
        </button>
      </div>
      {locationsQuery.isPending ? (
        <p role="status">Loading assigned locations…</p>
      ) : locationsQuery.isError ? (
        <div className="admin-panel p-4 sm:p-5" role="alert">
          {errorText(locationsQuery.error)}{" "}
          <button onClick={() => locationsQuery.refetch()} className="btn-neutral">
            Retry
          </button>
        </div>
      ) : !hasAccess ? (
        <div className="admin-panel p-4 sm:p-5">
          <MapPin className="mb-3 h-8 w-8 text-text-muted" />
          <h2 className="font-semibold">No pickup location assigned</h2>
          <p className="text-sm text-text-secondary">
            Contact an administrator to assign your account to a pickup location.
          </p>
        </div>
      ) : (
        <>
          {/* Location selection */}
          <div
            className={`admin-panel p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3`}
          >
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase text-text-muted">Operating location</p>
              <h2 className="mt-1 flex items-center gap-2 font-heading text-xl font-bold">
                <MapPin className="h-5 w-5 shrink-0 text-primary" />
                {activeLocation?.name ||
                  (admin ? "All pickup locations" : "All assigned locations")}
              </h2>
              <p className="text-sm text-text-secondary">
                {activeLocation
                  ? `${activeLocation.code} · ${activeLocation.addressLine}`
                  : admin
                    ? "Global pickup operations"
                    : `Showing orders across ${locations.length} assigned locations`}
                {activeLocation &&
                  !activeLocation.isActive &&
                  " · Inactive (existing collections only)"}
              </p>
            </div>
            {(admin || locations.length > 1) && (
              <div className="w-full min-w-0 space-y-1 sm:w-72">
                <label htmlFor="pickup-location-switcher" className="block text-sm font-medium">
                  Switch location
                </label>
                <Dropdown
                  triggerId="pickup-location-switcher"
                  ariaLabel="Switch pickup location"
                  trigger={
                    <span className="min-w-0 flex-1 truncate">
                      {activeLocation
                        ? `${activeLocation.name} · ${activeLocation.code}${activeLocation.isActive ? "" : " (Inactive)"}`
                        : admin
                          ? "All locations"
                          : "All assigned locations"}
                    </span>
                  }
                  fullWidth
                  portal
                  openOnHover={false}
                  align="right"
                  disabled={busy}
                  menuClassName="max-h-72 overflow-y-auto"
                >
                  {locationOptions.map((option) => (
                    <button
                      key={option.value || "all"}
                      type="button"
                      aria-pressed={locationId === option.value}
                      disabled={busy}
                      onClick={() => {
                        setSelected(option.value);
                        setPage(1);
                        setDialog(null);
                        setReissue(null);
                      }}
                      className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm transition-colors nr-hover-tint disabled:opacity-60 ${locationId === option.value ? "bg-primary/5 font-semibold text-primary" : "text-text"}`}
                    >
                      <MapPin className="h-4 w-4 shrink-0" />
                      <span className="min-w-0 flex-1 wrap-break-word">{option.label}</span>
                      {locationId === option.value && <Check className="h-3.5 w-3.5 shrink-0" />}
                    </button>
                  ))}
                </Dropdown>
              </div>
            )}
          </div>
          {/* Pickup overview */}
          <section className="space-y-3" aria-label="Pickup overview">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-heading text-lg font-bold">Pickup overview</h2>
              <span className="text-xs text-text-secondary">
                {admin
                  ? activeLocation?.name || "All pickup locations"
                  : `Across ${locations.length} assigned ${locations.length === 1 ? "location" : "locations"}`}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              {PICKUP_OVERVIEW_CARDS.map(([label, key, Icon]) => {
                const isActive =
                  tab === key && !search.trim() && (admin || !locationId || locations.length === 1);

                return (
                  <button
                    key={key}
                    type="button"
                    disabled={busy}
                    aria-pressed={isActive}
                    onClick={() => handleStatClick(key)}
                    className={`admin-panel p-4 sm:p-5 cursor-pointer text-left transition-all duration-200 nr-hover-border nr-hover-tint nr-hover-elevation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-60 ${isActive ? "border-primary/60 bg-primary/5 ring-1 ring-primary/20" : ""}`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-text-muted">
                      <span>{label}</span>
                      <Icon className="h-5 w-5 shrink-0 text-primary" />
                    </div>
                    <p className="mt-3 font-heading text-3xl font-bold tabular-nums">
                      {stats?.[key] ?? "-"}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>
          {admin && (
            <section className="admin-panel p-4 sm:p-5">
              {/* Queue search controls */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  className="btn-primary inline-flex items-center justify-center gap-2 w-full sm:w-auto"
                  onClick={() => setShowStaff((v) => !v)}
                  aria-expanded={showStaff}
                >
                  <Users className="h-4 w-4" /> Assigned staff <span>{showStaff ? "−" : "+"}</span>
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to="/admin/users"
                    className="btn-primary inline-flex items-center justify-center gap-2 w-full sm:w-auto"
                  >
                    <Users className="h-4 w-4" /> Manage staff <ChevronRight className="h-4 w-4" />
                  </Link>
                  <Link
                    to="/admin/pickup-locations"
                    className="btn-primary inline-flex items-center justify-center gap-2 w-full sm:w-auto"
                  >
                    <MapPin className="h-4 w-4" /> Manage locations
                  </Link>
                </div>
              </div>
              {showStaff && (
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  {(activeLocation ? [activeLocation] : locations).map((l) => (
                    <div key={l._id} className="rounded-lg border border-border p-3">
                      <p className="font-semibold">
                        {l.name} · {l.code}
                      </p>
                      {l.staff?.length ? (
                        l.staff.map((s) => (
                          <Link
                            key={s._id}
                            to={`/admin/users/${s._id}`}
                            className="mt-2 block text-sm text-primary"
                          >
                            {s.name} {s.isActive ? "" : "(Inactive)"}
                          </Link>
                        ))
                      ) : (
                        <p className="mt-2 text-sm text-text-secondary">No assigned staff</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
          {/* Pickup order queue */}
          <section className={`admin-panel p-4 sm:p-5 space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-heading text-lg font-bold">Order queue</h2>
                <button
                  type="button"
                  className="btn-neutral"
                  onClick={() => {
                    chooseTab("ready");
                    searchRef.current?.focus();
                  }}
                >
                  <ScanLine className="mr-1 inline h-4 w-4" />
                  Find order to verify
                </button>
              </div>
              <label className="relative w-full sm:w-72">
                <Search className="absolute left-3 top-3 h-4 w-4 text-text-muted" />
                <input
                  ref={searchRef}
                  className="admin-field pl-9"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value.slice(0, 100));
                    setPage(1);
                  }}
                  placeholder="Order ID, customer or phone"
                  aria-label="Search pickup orders"
                />
              </label>
            </div>
            {/* Queue filters */}
            <div
              className="flex flex-wrap gap-2 border-b border-border pb-3"
              aria-label="Filter pickup orders"
            >
              {tabs.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={tab === value}
                  className={tab === value ? "btn-primary" : "btn-neutral"}
                  onClick={() => chooseTab(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            {ordersQuery.isPending ? (
              <p role="status">Loading pickup orders…</p>
            ) : ordersQuery.isError ? (
              <p role="alert">
                {errorText(ordersQuery.error)}{" "}
                <button onClick={() => ordersQuery.refetch()} className="btn-neutral">
                  Retry
                </button>
              </p>
            ) : !orders.length ? (
              <div className="py-10 text-center text-text-muted">
                <Package className="mx-auto mb-3 h-8 w-8" />
                No matching orders.
              </div>
            ) : (
              <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
                {orders.map((order) => {
                  const canAct =
                    order.status === "ready_for_pickup" &&
                    order.paymentEligible &&
                    order.codeStatus !== "used";
                  const valid = order.codeStatus === "valid";
                  return (
                    <article
                      key={order._id}
                      className="space-y-3 rounded-xl border border-border bg-background p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold">#{order.orderNumber}</p>
                          <p className="text-xs text-text-secondary">
                            {order.pickupLocation?.name || "Unassigned location"}
                          </p>
                        </div>
                        <span className="rounded-full bg-surface px-2 py-1 text-xs font-medium capitalize">
                          {statusLabel(order.status)}
                        </span>
                      </div>
                      <div>
                        <p className="font-semibold">{order.shippingAddress?.name || "Customer"}</p>
                        <p className="text-sm text-text-secondary">
                          {order.shippingAddress?.phone}
                        </p>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span>
                          {order.items?.reduce((n, item) => n + item.quantity, 0)} items ·{" "}
                          {formatNaira(order.total)}
                        </span>
                        <span className="capitalize">{statusLabel(order.paymentStatus)}</span>
                      </div>
                      {order.status === "ready_for_pickup" && (
                        <div className="rounded-lg bg-surface p-2 text-xs">
                          <p
                            className={`font-semibold ${valid ? "text-emerald-600" : "text-amber-600"}`}
                          >
                            {codeLabels[order.codeStatus]}
                          </p>
                          <p className="text-text-muted">
                            Expires {dateLabel(order.handoffOtpExpiresAt)}
                          </p>
                          {!order.paymentEligible && (
                            <p className="text-rose-600">Payment not eligible - contact admin.</p>
                          )}
                        </div>
                      )}
                      {order.status === "picked_up" && (
                        <p className="text-xs text-text-secondary">
                          Collected {dateLabel(order.completedAt)}
                          {order.pickupConfirmedBy?.name && ` · ${order.pickupConfirmedBy.name}`}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                        <button className="btn-neutral" onClick={() => open(order, "detail")}>
                          View details
                        </button>
                        {canAct &&
                          (valid ? (
                            <button
                              className="btn-primary"
                              disabled={busy}
                              onClick={() => open(order, "verify")}
                            >
                              <ScanLine className="h-4 w-4" />
                              Verify code
                            </button>
                          ) : (
                            <button
                              className="btn-primary"
                              disabled={busy}
                              onClick={() => setReissue(order)}
                            >
                              <RefreshCw className="h-4 w-4" />
                              Reissue code
                            </button>
                          ))}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
            <div className="flex items-center justify-between gap-2 text-sm text-text-secondary">
              <span>
                Page {page} of {pages} · {ordersQuery.data?.meta?.total || 0} orders
              </span>
              <div className="flex gap-2">
                <button
                  className="btn-neutral"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </button>
                <button
                  className="btn-neutral"
                  disabled={page >= pages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </section>
        </>
      )}
      {dialog && hasAccess && (
        <PickupDialog
          key={`${dialog.order._id}-${dialog.mode}`}
          order={dialog.order}
          mode={dialog.mode}
          error={actionError}
          pending={confirmMutation.isPending}
          onClose={() => setDialog(null)}
          onConfirm={(payload) => confirmMutation.mutate({ id: dialog.order._id, payload })}
        />
      )}
      {/* Code reissue confirmation */}
      <ConfirmModal
        open={Boolean(reissue && hasAccess)}
        title="Reissue pickup code?"
        description={`A new code will be issued for #${reissue?.orderNumber || ""}. The old code will stop working. The customer will receive a notification and can view the new code in their account.`}
        confirmLabel="Reissue code"
        variant="primary"
        adminStyle
        onCancel={() => setReissue(null)}
        onConfirm={() => {
          if (reissue && !busy) reissueMutation.mutate(reissue._id);
          setReissue(null);
        }}
      />
    </div>
  );
}
