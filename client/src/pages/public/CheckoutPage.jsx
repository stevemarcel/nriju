import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import {
  Banknote,
  CircleAlert,
  CircleHelp,
  ShoppingBag,
  ReceiptText,
  Clock3,
  ImageIcon,
  Pencil,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Landmark,
  Loader2,
  LockKeyhole,
  MapPin,
  PackageCheck,
  ShieldCheck,
  Store,
  Tag,
  Truck,
} from "lucide-react";
import { AccountPageHeader, AccountSection } from "../../components/account/AccountShell";
import DemoNotice from "../../components/layout/DemoNotice";
import api from "../../services/api";
import { getCartItemProductId } from "../../slices/cartSlice";
import { useAppSelector } from "../../store/store";
import { formatNaira } from "../../utils/formatMoney";
import { formatVatRate } from "../../utils/pricing";
import { ConfirmModal } from "../../components/ui/ConfirmModal";
import {
  readCheckoutAttempt,
  saveCheckoutAttempt,
  forgetCheckoutAttempt,
  isCheckoutStorageEvent,
  reserveCheckoutAttempt,
  withCheckoutLock,
} from "../../utils/checkoutAttempt";

// * Pickup location loading placeholders.
const PICKUP_LOCATION_SKELETONS = [1, 2, 3];

const DELIVERY_OPTIONS = [
  {
    value: "thirdparty",
    label: "Third-party delivery",
    description: "Tracked delivery through an external logistics partner.",
    icon: Truck,
  },
  {
    value: "own",
    label: "Nriju own fleet",
    description: "Direct delivery by a Nriju courier, including fresh orders.",
    icon: PackageCheck,
  },
  {
    value: "pickup",
    label: "Pick up in store",
    description: "Choose a convenient Nriju collection point. No delivery fee.",
    icon: Store,
  },
];

const ADDRESS_FIELDS = [
  {
    key: "name",
    label: "Full name",
    autoComplete: "name",
    placeholder: "Your full name",
  },
  {
    key: "phone",
    label: "Phone number",
    autoComplete: "tel",
    placeholder: "+234",
  },
  {
    key: "line1",
    label: "Street address",
    autoComplete: "address-line1",
    placeholder: "House number and street",
  },
  {
    key: "line2",
    label: "Landmark or apartment",
    autoComplete: "address-line2",
    placeholder: "Optional",
    optional: true,
  },
  {
    key: "city",
    label: "City",
    autoComplete: "address-level2",
    placeholder: "City",
  },
  {
    key: "state",
    label: "State",
    autoComplete: "address-level1",
    placeholder: "State",
  },
];

const methodsForCart = (items) => {
  // * Distinct product types determine eligible fulfilment methods.
  const types = new Set(items.map((item) => item.product?.productType).filter(Boolean));
  if (types.has("cooked") || types.has("fresh") || !types.size) return ["own", "pickup"];
  return ["own", "thirdparty", "pickup"];
};

const CHECKOUT_STEPS = [
  { label: "Delivery", detail: "Choose how to receive your order", icon: Truck },
  { label: "Payment", detail: "Choose how to pay", icon: CreditCard },
  { label: "Confirmation", detail: "Review your order status", icon: PackageCheck },
];

const Stepper = ({ current }) => (
  <ol
    aria-label="Checkout progress"
    className="mb-6 grid grid-cols-3 gap-1.5 rounded-card border border-border-soft bg-background p-2 shadow-sm sm:gap-3 sm:p-3"
  >
    {CHECKOUT_STEPS.map(({ label, detail, icon: Icon }, index) => {
      const number = index + 1;
      const active = number === current;
      const complete = number < current;
      return (
        <li
          key={label}
          aria-current={active ? "step" : undefined}
          className={`min-w-0 rounded-xl border p-2.5 sm:p-3 ${active ? "border-primary/30 bg-accent-soft" : "border-transparent bg-background"}`}
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl sm:h-10 sm:w-10 ${active || complete ? "bg-primary text-on-accent" : "bg-background-soft text-text-secondary"}`}
            >
              {complete ? (
                <Check className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Icon className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0">
              <p
                className={`text-xs font-bold sm:text-sm ${active ? "text-primary" : "text-text"}`}
              >
                <span className="sr-only">Step {number}: </span>
                {label}
              </p>
              <p className="mt-0.5 hidden text-xs leading-5 text-text-secondary lg:block">
                {complete ? "Completed" : detail}
              </p>
            </div>
          </div>
        </li>
      );
    })}
  </ol>
);

const SelectionCard = ({
  icon: Icon,
  title,
  description,
  selected,
  disabled = false,
  onClick,
  horizontal = false,
  children,
}) => (
  <button
    type="button"
    aria-pressed={selected}
    disabled={disabled}
    onClick={onClick}
    className={`nr-focus flex w-full min-w-0 gap-3 rounded-xl border p-4 text-left transition-colors ${horizontal ? "items-start" : "flex-col"} ${disabled ? "cursor-not-allowed border-border bg-background-soft" : selected ? "border-primary bg-accent-soft" : "cursor-pointer border-border bg-background nr-hover-border nr-hover-tint"}`}
  >
    <span
      className={`flex items-center justify-between gap-2 ${horizontal ? "shrink-0" : "w-full"}`}
    >
      <span
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${selected ? "bg-primary text-on-accent" : "bg-accent-soft text-primary"}`}
      >
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      {!horizontal && (
        <span
          aria-hidden="true"
          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${selected ? "border-primary bg-primary text-on-accent" : "border-border bg-background"}`}
        >
          {selected && <Check className="h-3.5 w-3.5" />}
        </span>
      )}
    </span>
    <span className="block min-w-0 flex-1">
      <span
        className={`block font-heading text-base font-bold ${disabled ? "text-text-secondary" : "text-text"}`}
      >
        {title}
      </span>
      <span className="mt-1 block text-xs leading-5 text-text-secondary sm:text-sm">
        {description}
      </span>
      {children && <span className="mt-3 block">{children}</span>}
    </span>
    {horizontal && (
      <span
        aria-hidden="true"
        className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${selected ? "border-primary bg-primary text-on-accent" : "border-border bg-background"}`}
      >
        {selected && <Check className="h-3.5 w-3.5" />}
      </span>
    )}
  </button>
);

const CheckoutError = ({ children, onRetry, retrying }) => (
  <div
    role="alert"
    className="flex items-start gap-3 rounded-xl border border-error-border bg-error-soft p-4 text-sm leading-6 text-error"
  >
    <CircleAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
    <div className="min-w-0 flex-1">
      <p>{children}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          disabled={retrying}
          className="nr-focus mt-2 font-semibold underline disabled:opacity-50"
        >
          {retrying ? "Retrying…" : "Try again"}
        </button>
      )}
    </div>
  </div>
);

const money = (kobo) => (Number.isSafeInteger(kobo) ? formatNaira(kobo) : "-");

const OrderSummary = ({
  quote,
  itemCount,
  items,
  couponDraft,
  setCouponDraft,
  appliedCoupon,
  onApplyCoupon,
  onRemoveCoupon,
  couponPending,
  couponError,
  quotePending,
  quoteError,
  busy,
  step,
  paymentMethod,
  actionDisabled,
  onContinue,
  onBack,
}) => (
  <aside className="min-w-0 space-y-4 lg:sticky lg:top-6" aria-label="Order summary">
    {/* Order summary */}
    <AccountSection
      icon={ReceiptText}
      title="Order summary"
      description={`${itemCount} ${itemCount === 1 ? "item" : "items"} in your order`}
    >
      {/* Order items */}
      <ul
        className="max-h-64 space-y-3 overflow-y-auto overscroll-contain pr-1"
        aria-label="Items in your order"
      >
        {items.map((item) => (
          <li
            key={getCartItemProductId(item)}
            className="flex items-center gap-3 rounded-xl border border-border-soft bg-background p-2.5"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-background-soft text-text-secondary">
              {item.image ? (
                <img
                  src={item.image}
                  alt=""
                  className="h-full w-full object-cover"
                  loading="lazy"
                />
              ) : (
                <ImageIcon className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="wrap-break-word text-sm font-semibold text-text">
                {item.name || item.product?.name || "Product"}
              </p>
              <p className="mt-0.5 text-xs text-text-secondary">Quantity: {item.quantity}</p>
            </div>
          </li>
        ))}
      </ul>
      {/* Quote breakdown */}
      <dl
        className="mt-5 space-y-3 border-t border-border-soft pt-5 text-sm"
        aria-busy={quotePending}
      >
        <div className="flex justify-between gap-3">
          <dt className="text-text-secondary">Subtotal</dt>
          <dd className="font-semibold tabular-nums text-text">{money(quote?.subtotal)}</dd>
        </div>
        {quote?.discount > 0 && (
          <div className="flex justify-between gap-3 text-success">
            <dt>Discount</dt>
            <dd className="font-semibold tabular-nums">−{money(quote.discount)}</dd>
          </div>
        )}
        <div className="flex justify-between gap-3">
          <dt className="text-text-secondary">
            VAT {quote ? `(${formatVatRate(quote.vatRateBasisPoints)}%)` : ""}
          </dt>
          <dd className="font-medium tabular-nums text-text">{money(quote?.vatAmount)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-text-secondary">Delivery</dt>
          <dd
            className={`font-medium tabular-nums ${quote?.deliveryFee === 0 ? "text-success" : "text-text"}`}
          >
            {quote ? (quote.deliveryFee === 0 ? "Free" : money(quote.deliveryFee)) : "-"}
          </dd>
        </div>
      </dl>
      {/* Coupon form */}
      <form className="mt-5 border-t border-border-soft pt-5" onSubmit={onApplyCoupon}>
        <label
          htmlFor="checkout-coupon"
          className="flex items-center gap-2 text-sm font-semibold text-text"
        >
          <Tag className="h-4 w-4 text-primary" aria-hidden="true" /> Coupon code
        </label>
        <div className="mt-2 flex gap-2">
          <input
            id="checkout-coupon"
            value={couponDraft}
            disabled={busy}
            onChange={(event) => setCouponDraft(event.target.value.toUpperCase())}
            placeholder="Enter code"
            className="account-field min-w-0 flex-1"
          />
          <button
            type="submit"
            disabled={
              busy || couponPending || quotePending || quoteError || !quote || !couponDraft.trim()
            }
            className="btn-outline shrink-0 px-3"
          >
            {couponPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-label="Checking coupon" />
            ) : (
              "Apply"
            )}
          </button>
        </div>
        {appliedCoupon && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p
              className={`flex items-center gap-1.5 text-xs font-semibold ${quoteError ? "text-text-secondary" : "text-success"}`}
              role="status"
            >
              {!quoteError && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
              {appliedCoupon}
              {quoteError ? " · Check eligibility" : " applied."}
            </p>
            <button
              type="button"
              disabled={busy || couponPending}
              className="nr-focus text-xs font-semibold text-primary underline disabled:opacity-50"
              onClick={onRemoveCoupon}
            >
              Remove
            </button>
          </div>
        )}
        {couponError && (
          <p className="mt-2 text-xs leading-5 text-error" role="alert">
            {couponError}
          </p>
        )}
      </form>
      {/* Final payable amount */}
      <div
        className="mt-5 rounded-xl border border-primary/15 bg-accent-soft p-4"
        aria-live="polite"
      >
        <p className="text-xs font-bold uppercase tracking-wider text-primary">
          {step === 2 && paymentMethod === "offline" ? "Total payable at handoff" : "Order total"}
        </p>
        <div className="mt-1 flex items-center gap-2 font-heading text-2xl font-bold tabular-nums text-text sm:text-3xl">
          {quotePending ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              <span className="text-sm font-semibold">Updating…</span>
            </>
          ) : (
            money(quote?.total)
          )}
        </div>
        <p className="mt-1 text-xs leading-5 text-text-secondary">
          {quoteError
            ? "Unable to confirm the total."
            : quote
              ? "Includes VAT and applicable delivery charges."
              : "Choose a delivery option to confirm the total."}
        </p>
      </div>
      <button
        type="button"
        disabled={actionDisabled}
        onClick={onContinue}
        className="btn-primary mt-4 w-full min-h-12"
      >
        {busy ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Processing order…
          </>
        ) : step === 1 ? (
          <>
            Continue to payment <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </>
        ) : paymentMethod === "paystack" ? (
          <>
            Continue to Paystack <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </>
        ) : (
          <>
            Place order <Check className="h-4 w-4" aria-hidden="true" />
          </>
        )}
      </button>
      {step === 2 && (
        <button type="button" disabled={busy} onClick={onBack} className="btn-outline mt-2 w-full">
          <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Back to delivery
        </button>
      )}
    </AccountSection>
    {/* Checkout security guidance */}
    <div className="rounded-card border border-border-soft bg-background p-4 shadow-sm">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-primary">
          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <p className="font-heading text-sm font-bold text-text">Shop with confidence</p>
          <p className="mt-1 text-xs leading-5 text-text-secondary">
            Prices are verified by Nriju. Online payments are processed securely by Paystack.
          </p>
          <Link
            to="/help"
            className="nr-focus mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
          >
            Checkout help <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  </aside>
);

const CheckoutPage = () => {
  // * Navigation, account cart and eligible delivery methods.
  const navigate = useNavigate();
  const { items } = useAppSelector((state) => state.cart);
  const { user } = useAppSelector((state) => state.auth);
  const availableMethods = useMemo(() => methodsForCart(items), [items]);
  // * Checkout steps, fulfilment, payment and coupon form state.
  const [step, setStep] = useState(1);
  const [deliveryMethod, setDeliveryMethod] = useState(() =>
    availableMethods.includes("thirdparty") ? "thirdparty" : "own",
  );
  const [pickupLocationId, setPickupLocationId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("paystack");
  const [couponDraft, setCouponDraft] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState("");
  const [couponError, setCouponError] = useState("");
  const [formError, setFormError] = useState("");
  // * A saved attempt is shared by checkout tabs for this authenticated account.
  const userId = user?._id;
  // * Saved checkout recovery and new-attempt confirmation.
  const [savedAttempt, setSavedAttempt] = useState(null);
  const [attemptBusy, setAttemptBusy] = useState(false);
  const [confirmNewCheckout, setConfirmNewCheckout] = useState(null);
  // * Prevent overlapping order submissions.
  const placingOrder = useRef(false);

  // ! Refresh the recovery controls when another tab submits or closes an attempt.
  useEffect(() => {
    const sync = () => {
      try {
        setSavedAttempt(readCheckoutAttempt(userId));
      } catch {
        setSavedAttempt(null);
        setFormError("Your saved checkout could not be read. Check My orders before trying again.");
      }
    };
    const onStorage = (event) => {
      if (isCheckoutStorageEvent(event, userId)) sync();
    };
    sync();
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [userId]);

  // * Default address used to initialize checkout.
  const savedAddress = user?.addresses?.find((entry) => entry.isDefault) || user?.addresses?.[0];
  // * Delivery address draft.
  const [address, setAddress] = useState({
    name: savedAddress?.name || user?.name || "",
    phone: savedAddress?.phone || user?.phone || "",
    line1: savedAddress?.line1 || "",
    line2: savedAddress?.line2 || "",
    city: savedAddress?.city || "",
    state: savedAddress?.state || "",
  });

  // * Canonical order items for the server quote.
  const orderItems = useMemo(
    () =>
      items.map((item) => ({
        productId: getCartItemProductId(item),
        quantity: item.quantity,
      })),
    [items],
  );
  // * Item count.
  const itemCount = items.reduce((total, item) => total + item.quantity, 0);
  // * Quote payload.
  const quotePayload = useMemo(
    () => ({
      items: orderItems,
      deliveryMethod,
      ...(deliveryMethod !== "pickup" && address.state
        ? { shippingAddress: { state: address.state } }
        : {}),
      ...(appliedCoupon ? { couponCode: appliedCoupon } : {}),
      ...(deliveryMethod === "pickup" && pickupLocationId ? { pickupLocationId } : {}),
    }),
    [address.state, appliedCoupon, deliveryMethod, orderItems, pickupLocationId],
  );

  // * Available pickup locations and server-calculated checkout quote.
  const pickupQuery = useQuery({
    queryKey: ["pickup-locations", "active"],
    queryFn: async () => (await api.get("/pickup-locations")).data.data || [],
  });
  const quoteQuery = useQuery({
    queryKey: ["checkout-quote", quotePayload],
    queryFn: async () =>
      (
        await api.post("/checkout/quote", quotePayload, {
          skipGlobalErrorToast: true,
        })
      ).data.data,
    enabled: items.length > 0 && (deliveryMethod !== "pickup" || Boolean(pickupLocationId)),
    retry: false,
  });
  // * Quote.
  const quote = quoteQuery.data;

  // * Coupon validation, order creation and payment initialization mutations.
  const couponMutation = useMutation({
    mutationFn: async (code) =>
      (
        await api.post(
          "/checkout/quote",
          { ...quotePayload, couponCode: code },
          { skipGlobalErrorToast: true },
        )
      ).data.data,
    onSuccess: (_data, code) => {
      setAppliedCoupon(code);
      setCouponError("");
    },
    onError: (error) => {
      setCouponError(error?.response?.data?.message || "That coupon could not be applied.");
    },
  });

  const createOrder = useMutation({
    mutationFn: ({ payload, key }) =>
      api.post("/orders", payload, {
        headers: { "Idempotency-Key": key },
        timeout: 30000,
        skipGlobalErrorToast: true,
      }),
  });
  const initializePayment = useMutation({
    mutationFn: (orderId) =>
      api.post("/payments/initialize", {
        orderId,
        callbackUrl: `${window.location.origin}/checkout/result`,
      }),
  });

  // ---

  // ? Choose delivery.
  const chooseDelivery = (method) => {
    if (!availableMethods.includes(method)) return;
    setDeliveryMethod(method);
    setPickupLocationId("");
    setFormError("");
    if (method === "thirdparty" && paymentMethod !== "paystack") setPaymentMethod("paystack");
  };

  // ? Continue to payment.
  const continueToPayment = () => {
    if (deliveryMethod === "pickup" && !pickupLocationId) {
      setFormError("Choose a pickup point to continue.");
      return;
    }
    if (deliveryMethod !== "pickup") {
      const missing = ADDRESS_FIELDS.filter(
        (field) => !field.optional && !address[field.key].trim(),
      );
      if (missing.length) {
        setFormError("Complete all required shipping address fields.");
        return;
      }
    }
    if (!quote || quoteQuery.isError || quoteQuery.isFetching || couponMutation.isPending) {
      setFormError(
        quoteQuery.error?.response?.data?.message || "We could not confirm this delivery option.",
      );
      return;
    }
    setFormError("");
    setStep(2);
  };

  // ? Validate the coupon against the server quote.
  const handleApplyCoupon = (event) => {
    event.preventDefault();
    const code = couponDraft.trim().toUpperCase();
    if (
      code &&
      quote &&
      !quoteQuery.isError &&
      !couponMutation.isPending &&
      !quoteQuery.isFetching &&
      !createOrder.isPending &&
      !initializePayment.isPending
    )
      couponMutation.mutate(code);
  };

  // ? Return to an existing order without starting another payment or clearing a new cart.
  const goToSavedOrder = (order) => {
    const mode = order.paymentMethod === "paystack" ? "" : "&mode=offline";
    navigate(`/checkout/result?order=${order._id}${mode}`, { replace: true });
  };

  // ? Resolve an uncertain submission even if stock changes make the current quote invalid.
  const resolveSavedCheckout = async (startNew = false, expectedKey = savedAttempt?.key) => {
    if (placingOrder.current) return;
    placingOrder.current = true;
    setAttemptBusy(true);
    setFormError("");
    try {
      const order = await withCheckoutLock(userId, async () => {
        const attempt = readCheckoutAttempt(userId);
        if (!attempt) {
          setSavedAttempt(null);
          return null;
        }
        if (expectedKey && attempt.key !== expectedKey) {
          setSavedAttempt(attempt);
          throw new Error("Checkout changed in another tab. Review the saved checkout first.");
        }
        const config = {
          headers: { "Idempotency-Key": attempt.key },
          skipGlobalErrorToast: true,
          timeout: 30000,
        };
        if (startNew) {
          const {
            data: { data },
          } = await api.post("/orders/checkout-attempt/close", {}, config);
          if (
            data.state === "abandoned" ||
            (data.state === "completed" && attempt.orderId === data.order?._id)
          ) {
            forgetCheckoutAttempt(userId);
            setSavedAttempt(null);
            return null;
          }
          // An order won the race. Show it before allowing an independent new checkout.
          const recovered = { ...attempt, orderId: data.order._id };
          saveCheckoutAttempt(userId, recovered);
          setSavedAttempt(recovered);
          return data.order;
        }
        const {
          data: { data },
        } = await api.get("/orders/checkout-attempt", config);
        const recovered = { ...attempt, orderId: data._id };
        saveCheckoutAttempt(userId, recovered);
        setSavedAttempt(recovered);
        return data;
      });
      if (order) goToSavedOrder(order);
    } catch (error) {
      setFormError(
        error?.response?.status === 404
          ? "No order is recorded yet. Retry the same checkout, or close it safely before starting another."
          : error?.response?.data?.message ||
              error.message ||
              "Could not check the previous order.",
      );
    } finally {
      placingOrder.current = false;
      setAttemptBusy(false);
    }
  };

  // ? Persist the key before the request; keep it on every uncertain outcome.
  const handlePlaceOrder = async () => {
    if (placingOrder.current) return;
    if (
      !quote ||
      quoteQuery.isError ||
      quoteQuery.isFetching ||
      couponMutation.isPending ||
      createOrder.isPending ||
      initializePayment.isPending
    )
      return;
    placingOrder.current = true;
    setAttemptBusy(true);
    let createdOrder;
    setFormError("");
    try {
      const selectedPayment =
        paymentMethod === "offline"
          ? deliveryMethod === "pickup"
            ? "pay_at_pickup"
            : "pay_on_delivery"
          : "paystack";
      const payload = {
        items: orderItems,
        deliveryMethod,
        paymentMethod: selectedPayment,
        shippingAddress: address,
        ...(pickupLocationId ? { pickupLocationId } : {}),
        ...(appliedCoupon ? { couponCode: appliedCoupon } : {}),
      };
      const response = await withCheckoutLock(userId, async () => {
        const previous = readCheckoutAttempt(userId);
        if (savedAttempt?.key && previous?.key !== savedAttempt.key) {
          setSavedAttempt(previous);
          throw new Error("Checkout changed in another tab. Review the checkout and try again.");
        }
        const attempt = await reserveCheckoutAttempt(userId, payload);
        setSavedAttempt(attempt);
        const result = await createOrder.mutateAsync({ payload, key: attempt.key });
        const recovered = { ...attempt, orderId: result.data.data._id };
        setSavedAttempt(recovered);
        // The original saved key is sufficient for recovery if this second write fails.
        try {
          saveCheckoutAttempt(userId, recovered);
        } catch {
          // The order is already saved on the server.
        }
        return result;
      });
      const order = response.data.data;
      createdOrder = order;
      if (response.status === 200) {
        goToSavedOrder(order);
        return;
      }

      const pending = {
        orderId: order._id,
        createdAt: Date.now(),
        clearCart: true,
        cartFingerprint: JSON.stringify(
          orderItems.map((i) => [String(i.productId), i.quantity]).sort(),
        ),
      };
      sessionStorage.setItem("nriju:pending-payment", JSON.stringify(pending));

      if (selectedPayment === "paystack") {
        const payment = await initializePayment.mutateAsync(order._id);
        if (payment.data.data.status !== "checkout" || !payment.data.data.authorization_url) {
          navigate(`/checkout/result?order=${order._id}`, { replace: true });
          return;
        }
        sessionStorage.setItem(
          "nriju:pending-payment",
          JSON.stringify({ ...pending, reference: payment.data.data.reference }),
        );
        window.location.assign(payment.data.data.authorization_url);
        return;
      }

      goToSavedOrder(order);
    } catch (error) {
      if (createdOrder) {
        goToSavedOrder(createdOrder);
        return;
      }
      setFormError(
        error?.response?.data?.message ||
          (error?.response
            ? "We could not place your order. Check your saved checkout before trying again."
            : error.message) ||
          "We could not place your order. Check your saved checkout before trying again.",
      );
    } finally {
      placingOrder.current = false;
      setAttemptBusy(false);
    }
  };

  // * Collection options, offline eligibility and submission progress.
  const pickupLocations = pickupQuery.data || [];
  const offlineAllowed =
    quote?.payOnDelivery?.enabled && ["own", "pickup"].includes(deliveryMethod);
  const busy = attemptBusy || createOrder.isPending || initializePayment.isPending;

  const firstPickupLocationId = pickupLocations[0]?._id;

  // Hooks must run before the empty-cart return.
  useEffect(() => {
    if (
      items.length > 0 &&
      deliveryMethod === "pickup" &&
      pickupQuery.isSuccess &&
      firstPickupLocationId &&
      !pickupLocationId
    ) {
      setPickupLocationId(firstPickupLocationId);
    }
  }, [
    items.length,
    deliveryMethod,
    pickupQuery.isSuccess,
    firstPickupLocationId,
    pickupLocationId,
  ]);

  // * Selected fulfilment details and checkout submission eligibility.
  const selectedPickup = pickupLocations.find((location) => location._id === pickupLocationId);
  const selectedDelivery = DELIVERY_OPTIONS.find((option) => option.value === deliveryMethod);
  const quotePending =
    quoteQuery.isFetching || (quoteQuery.isPending && quoteQuery.fetchStatus !== "idle");
  const actionDisabled =
    busy ||
    couponMutation.isPending ||
    quotePending ||
    !quote ||
    quoteQuery.isError ||
    (deliveryMethod === "pickup" && !selectedPickup) ||
    !availableMethods.includes(deliveryMethod) ||
    (step === 2 && paymentMethod === "offline" && !offlineAllowed);
  // ---

  // ? Back to delivery.
  const backToDelivery = () => {
    setFormError("");
    setStep(1);
  };

  // ! Reset scroll on checkout step changes.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [step]);

  // ! Scroll checkout errors into view.
  useEffect(() => {
    if (formError)
      document.getElementById("checkout-form-error")?.scrollIntoView({ block: "nearest" });
  }, [formError]);

  return (
    <main className="min-h-screen bg-background-soft">
      {/* Portfolio disclaimer */}
      <DemoNotice />
      {/* Checkout header */}
      <div className="border-b border-border-soft bg-background">
        <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-3 px-3 sm:px-6 lg:px-8">
          <img
            src="/assets/logos/nriju-logo-full-colour.png"
            alt="Nriju"
            className="h-auto w-24 sm:w-28"
          />
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-text-secondary sm:text-sm">
            <LockKeyhole className="h-4 w-4 text-primary" aria-hidden="true" /> Secure checkout
          </span>
        </div>
      </div>
      <div className="mx-auto w-full max-w-7xl px-3 pb-10 pt-5 sm:px-6 sm:pt-7 lg:px-8">
        {/* Navigation and support */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {busy ? (
            <button type="button" disabled className="btn-outline min-h-10 px-3">
              <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Back to cart
            </button>
          ) : (
            <Link to="/cart" className="btn-outline min-h-10 px-3">
              <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Back to cart
            </Link>
          )}
          <Link to="/help" className="btn-outline min-h-10 px-3">
            <CircleHelp className="h-4 w-4" aria-hidden="true" /> Need help?
          </Link>
        </div>
        {/* Checkout introduction */}
        <AccountPageHeader
          icon={ShoppingBag}
          eyebrow="Secure checkout"
          title="Complete your order"
          description="Choose how to receive your order, confirm your details and pay securely."
        >
          {items.length > 0 && (
            <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
              <LockKeyhole className="h-3.5 w-3.5" aria-hidden="true" /> Step {step} of 3 ·{" "}
              {CHECKOUT_STEPS[step - 1].label}
            </p>
          )}
        </AccountPageHeader>
        {/* Saved checkout recovery remains available even when the cart is empty or the quote fails. */}
        {savedAttempt && (
          <div className="account-card mb-5 space-y-3">
            <h2 className="font-heading font-bold text-text">Previous checkout</h2>
            <p className="text-sm leading-6 text-text-secondary">
              {savedAttempt.orderId
                ? "An earlier order was saved. View it or explicitly start a new checkout. Starting a new checkout does not cancel that order."
                : "An earlier submission may still be processing. Check it, retry the same details, or safely close it before starting a new checkout."}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => resolveSavedCheckout()}
                className="btn-outline"
              >
                Check previous order <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmNewCheckout(savedAttempt.key)}
                className="btn-outline"
              >
                Start new checkout
              </button>
            </div>
          </div>
        )}
        {/* Surface recovery errors even when no cart is available. */}
        {!items.length && formError && (
          <div id="checkout-form-error" className="mb-5">
            <CheckoutError>{formError}</CheckoutError>
          </div>
        )}
        {!items.length ? (
          <div className="account-card flex min-h-80 flex-col items-center justify-center text-center">
            <span className="mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-accent-soft text-primary">
              <ShoppingBag className="h-9 w-9" aria-hidden="true" />
            </span>
            <h2 className="font-heading text-2xl font-bold text-text">Your cart is empty</h2>
            <p className="mt-2 max-w-sm text-sm leading-6 text-text-secondary">
              Add your favourite products to your cart before checking out.
            </p>
            <Link to="/shop" className="btn-primary mt-6">
              <ShoppingBag className="h-4 w-4" aria-hidden="true" /> Explore the shop{" "}
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <>
            {/* Checkout progress */}
            <Stepper current={step} />
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)] xl:gap-7">
              {/* Delivery and payment forms */}
              <div className="min-w-0 space-y-5">
                {step === 1 ? (
                  <>
                    {/* Fulfilment method selection */}
                    <AccountSection
                      icon={Truck}
                      title="Delivery method"
                      description="Choose the option that works best for your order."
                    >
                      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                        {DELIVERY_OPTIONS.map((option) => {
                          const disabled =
                            !availableMethods.includes(option.value) ||
                            (option.value === "pickup" &&
                              pickupQuery.isSuccess &&
                              !pickupLocations.length);
                          return (
                            <SelectionCard
                              key={option.value}
                              icon={option.icon}
                              title={option.label}
                              selected={deliveryMethod === option.value}
                              disabled={disabled || couponMutation.isPending}
                              onClick={() => chooseDelivery(option.value)}
                              description={
                                disabled
                                  ? option.value === "pickup"
                                    ? "No pickup points are available right now."
                                    : "Unavailable for fresh or cooked items in your cart."
                                  : option.description
                              }
                            />
                          );
                        })}
                      </div>
                      <div className="mt-4 flex items-start gap-2 rounded-xl border border-border-soft bg-background-soft p-3 text-xs leading-5 text-text-secondary">
                        <Clock3
                          className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                        <span>
                          {quote?.eta ? (
                            <>
                              Estimated fulfilment:{" "}
                              <strong className="font-semibold text-text">{quote.eta}</strong>
                            </>
                          ) : (
                            "Delivery options and estimates depend on the products in your cart."
                          )}
                        </span>
                      </div>
                    </AccountSection>
                    {deliveryMethod === "pickup" ? (
                      <AccountSection
                        icon={MapPin}
                        title="Pickup location"
                        description="Choose where you would like to collect your order."
                      >
                        {pickupQuery.isPending && (
                          <div
                            className="space-y-3"
                            role="status"
                            aria-label="Loading pickup locations"
                          >
                            {PICKUP_LOCATION_SKELETONS.map((n) => (
                              <div key={n} className="nr-skeleton h-20 w-full" />
                            ))}
                          </div>
                        )}
                        {pickupQuery.isError && (
                          <CheckoutError
                            onRetry={() => pickupQuery.refetch()}
                            retrying={pickupQuery.isFetching}
                          >
                            We could not load pickup locations. Please try again.
                          </CheckoutError>
                        )}
                        {pickupQuery.isSuccess && !pickupLocations.length && (
                          <div className="rounded-xl border border-border-soft bg-background-soft p-5 text-center text-sm text-text-secondary">
                            No pickup points are currently available. Choose another delivery
                            method.
                          </div>
                        )}
                        <div className="max-h-112 space-y-3 overflow-y-auto overscroll-contain p-1">
                          {pickupLocations.map((location) => {
                            const selected = pickupLocationId === location._id;
                            return (
                              <button
                                key={location._id}
                                type="button"
                                aria-pressed={selected}
                                disabled={couponMutation.isPending}
                                onClick={() => {
                                  setPickupLocationId(location._id);
                                  setFormError("");
                                }}
                                className={`nr-focus flex w-full items-start gap-3 rounded-xl border p-4 text-left transition-colors ${selected ? "border-primary bg-accent-soft" : "border-border bg-background nr-hover-border nr-hover-tint"}`}
                              >
                                <span
                                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${selected ? "bg-primary text-on-accent" : "bg-accent-soft text-primary"}`}
                                >
                                  <MapPin className="h-5 w-5" aria-hidden="true" />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block font-heading text-base font-bold text-text">
                                    {location.name}
                                  </span>
                                  <span className="mt-1 block wrap-break-word text-sm leading-5 text-text-secondary">
                                    {[location.addressLine, location.city, location.state]
                                      .filter(Boolean)
                                      .join(", ")}
                                  </span>
                                  {location.openingHours && (
                                    <span className="mt-2 block text-xs font-semibold text-text">
                                      {location.openingHours}
                                    </span>
                                  )}
                                  {location.instructions && (
                                    <span className="mt-1 block text-xs leading-5 text-text-secondary">
                                      {location.instructions}
                                    </span>
                                  )}
                                </span>
                                <span
                                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${selected ? "border-primary bg-primary text-on-accent" : "border-border bg-background"}`}
                                  aria-hidden="true"
                                >
                                  {selected && <Check className="h-3.5 w-3.5" />}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </AccountSection>
                    ) : (
                      <AccountSection
                        icon={Building2}
                        title="Shipping address"
                        description="Tell us where to deliver your order."
                      >
                        <div className="grid gap-4 sm:grid-cols-2 sm:gap-5">
                          {ADDRESS_FIELDS.map((field) => (
                            <div
                              key={field.key}
                              className={
                                field.key === "line1" || field.key === "line2"
                                  ? "sm:col-span-2"
                                  : ""
                              }
                            >
                              <label
                                htmlFor={`address-${field.key}`}
                                className="mb-2 block text-sm font-semibold text-text"
                              >
                                {field.label}
                                {field.optional ? (
                                  <span className="ml-1 text-xs font-normal text-text-secondary">
                                    (optional)
                                  </span>
                                ) : (
                                  <span className="ml-1 text-primary">*</span>
                                )}
                              </label>
                              <input
                                id={`address-${field.key}`}
                                type={field.key === "phone" ? "tel" : "text"}
                                required={!field.optional}
                                autoComplete={field.autoComplete}
                                value={address[field.key]}
                                onChange={(event) =>
                                  setAddress((current) => ({
                                    ...current,
                                    [field.key]: event.target.value,
                                  }))
                                }
                                placeholder={field.placeholder}
                                className="account-field"
                              />
                            </div>
                          ))}
                        </div>
                        <p className="mt-5 flex items-start gap-2 border-t border-border-soft pt-4 text-xs leading-5 text-text-secondary">
                          <ShieldCheck
                            className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                            aria-hidden="true"
                          />{" "}
                          Your contact details are used to fulfil this order and coordinate
                          delivery.
                        </p>
                      </AccountSection>
                    )}
                  </>
                ) : (
                  <>
                    <AccountSection
                      icon={PackageCheck}
                      title="Fulfilment details"
                      description="Review your delivery or pickup information."
                      action={
                        <button
                          type="button"
                          disabled={busy}
                          onClick={backToDelivery}
                          className="btn-outline min-h-10 px-3"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" /> Edit
                        </button>
                      }
                    >
                      <div className="grid gap-4 rounded-xl border border-border-soft bg-background-soft p-4 text-sm sm:grid-cols-2">
                        <div>
                          <p className="text-xs font-semibold text-text-secondary">Method</p>
                          <p className="mt-1 font-semibold text-text">{selectedDelivery?.label}</p>
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-text-secondary">
                            Estimated fulfilment
                          </p>
                          <p className="mt-1 font-semibold text-text">
                            {quote?.eta || "Confirmed after order placement"}
                          </p>
                        </div>
                        <div className="sm:col-span-2">
                          <p className="text-xs font-semibold text-text-secondary">
                            {deliveryMethod === "pickup" ? "Collection point" : "Delivery address"}
                          </p>
                          <p className="mt-1 wrap-break-word font-semibold text-text">
                            {deliveryMethod === "pickup"
                              ? selectedPickup?.name || "Choose a pickup point"
                              : [address.line1, address.line2, address.city, address.state]
                                  .filter(Boolean)
                                  .join(", ")}
                          </p>
                          {deliveryMethod === "pickup" && selectedPickup && (
                            <p className="mt-1 wrap-break-word text-text-secondary">
                              {[
                                selectedPickup.addressLine,
                                selectedPickup.city,
                                selectedPickup.state,
                              ]
                                .filter(Boolean)
                                .join(", ")}
                            </p>
                          )}
                          {deliveryMethod !== "pickup" && (
                            <p className="mt-1 wrap-break-word text-text-secondary">
                              {[address.name, address.phone].filter(Boolean).join(" · ")}
                            </p>
                          )}
                        </div>
                      </div>
                    </AccountSection>
                    <AccountSection
                      icon={CreditCard}
                      title="Payment method"
                      description="Choose how you would like to pay for this order."
                    >
                      <div className="space-y-3">
                        <SelectionCard
                          horizontal
                          icon={CreditCard}
                          title="Pay securely with Paystack"
                          selected={paymentMethod === "paystack"}
                          disabled={busy}
                          onClick={() => setPaymentMethod("paystack")}
                          description="You will be redirected to Paystack to choose an available payment method and complete your payment."
                        >
                          <span className="inline-flex items-center gap-2 text-xs font-semibold text-primary">
                            <Landmark className="h-4 w-4" aria-hidden="true" /> Hosted and verified
                            by Paystack
                          </span>
                        </SelectionCard>
                        <SelectionCard
                          horizontal
                          icon={Banknote}
                          title={
                            deliveryMethod === "pickup" ? "Pay at pickup" : "Payment on delivery"
                          }
                          selected={paymentMethod === "offline"}
                          disabled={busy || !offlineAllowed}
                          onClick={() => setPaymentMethod("offline")}
                          description={
                            offlineAllowed
                              ? "Pay the exact order total by cash, POS or transfer at handoff."
                              : "This option is unavailable for the selected delivery method or order value."
                          }
                        />
                      </div>
                      {paymentMethod === "offline" &&
                        offlineAllowed &&
                        deliveryMethod !== "pickup" && (
                          <div className="mt-4 flex items-start gap-2 rounded-xl border border-primary/15 bg-accent-soft p-3 text-xs leading-5 text-text-secondary">
                            <ShieldCheck
                              className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                              aria-hidden="true"
                            />{" "}
                            Share your six-digit handoff code only after you have received the order
                            and completed payment.
                          </div>
                        )}
                    </AccountSection>
                  </>
                )}
                {quoteQuery.isError && (
                  <CheckoutError
                    onRetry={() => quoteQuery.refetch()}
                    retrying={quoteQuery.isFetching}
                  >
                    {quoteQuery.error?.response?.data?.message ||
                      "We could not confirm the order total. Please try again."}
                  </CheckoutError>
                )}
                {formError && (
                  <div id="checkout-form-error">
                    <CheckoutError>{formError}</CheckoutError>
                  </div>
                )}
              </div>
              {/* Order summary and submission */}
              <OrderSummary
                quote={quoteQuery.isError ? null : quote}
                items={items}
                itemCount={itemCount}
                couponDraft={couponDraft}
                setCouponDraft={setCouponDraft}
                appliedCoupon={appliedCoupon}
                onApplyCoupon={handleApplyCoupon}
                onRemoveCoupon={() => {
                  setAppliedCoupon("");
                  setCouponDraft("");
                  setCouponError("");
                }}
                couponPending={couponMutation.isPending}
                couponError={couponError}
                quotePending={quotePending}
                quoteError={quoteQuery.isError}
                busy={busy}
                step={step}
                paymentMethod={paymentMethod}
                actionDisabled={actionDisabled}
                onContinue={step === 1 ? continueToPayment : handlePlaceOrder}
                onBack={backToDelivery}
              />
            </div>
          </>
        )}
        {/* Explicitly close a saved attempt; this never cancels a committed order. */}
        <ConfirmModal
          open={Boolean(confirmNewCheckout)}
          title="Start a new checkout?"
          description="We will check and close the previous submission if no order was created. An existing order will not be cancelled."
          confirmLabel="Start new checkout"
          variant="primary"
          onConfirm={() => {
            const key = confirmNewCheckout;
            setConfirmNewCheckout(null);
            resolveSavedCheckout(true, key);
          }}
          onCancel={() => setConfirmNewCheckout(null)}
        />
        {/* Checkout footer */}
        <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border-soft pt-5 text-xs text-text-secondary">
          <span>Nriju · Secure checkout</span>
          <div className="flex flex-wrap gap-4">
            <Link to="/help" className="nr-hover-text hover:underline">
              Help centre
            </Link>
            <Link to="/privacy" className="nr-hover-text hover:underline">
              Privacy
            </Link>
            <Link to="/returns" className="nr-hover-text hover:underline">
              Returns
            </Link>
          </div>
        </footer>
      </div>
    </main>
  );
};

export default CheckoutPage;
