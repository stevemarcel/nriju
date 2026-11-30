import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ImageIcon,
  Minus,
  PackageCheck,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Store,
  Truck,
  Trash2,
} from "lucide-react";
import { useAppDispatch, useAppSelector } from "../../store/store";
import { changeQuantity, deleteItem, getCartItemProductId } from "../../slices/cartSlice";
import ProductCard from "../../components/ui/ProductCard";
import api from "../../services/api";
import { usePublicSettings } from "../../hooks/usePublicSettings";
import { formatNaira } from "../../utils/formatMoney";
import { calculateVatKobo, configuredVatRateBasisPoints, formatVatRate } from "../../utils/pricing";

const productFromItem = (item) =>
  item.product && typeof item.product === "object" ? item.product : null;

const categoryNameFrom = (product) =>
  product?.category && typeof product.category === "object" ? product.category.name : "";

const quantityButton =
  "inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-button text-text-secondary transition-colors hover:bg-accent-soft hover:text-primary active:bg-accent-soft focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-text-secondary motion-reduce:transition-none";

const primaryButton =
  "group inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-button bg-primary px-5 py-3 text-sm font-bold text-on-accent shadow-sm transition-all hover:opacity-90 hover:shadow-soft active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transform-none motion-reduce:transition-none";

const secondaryButton =
  "group inline-flex min-h-11 items-center justify-center gap-2 rounded-button border border-primary bg-transparent px-4 py-2.5 text-sm font-semibold text-primary transition-colors duration-200 hover:bg-primary hover:text-on-accent active:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none";

const CartLineItem = ({ item, onDecrease, onIncrease, onRemove }) => {
  const product = productFromItem(item);
  const categoryName = categoryNameFrom(product);
  const productMeta = [categoryName, item.unit].filter(Boolean).join(" / ");
  const available = item.maxAvailable > 0 ? item.maxAvailable : product?.stock;
  const hasKnownStock = available != null && available !== "" && Number.isFinite(Number(available));
  const isSoldOut = hasKnownStock && Number(available) <= 0;
  const isLowStock = hasKnownStock && Number(available) > 0 && Number(available) <= 10;
  const canIncrease = !hasKnownStock || item.quantity < Number(available);
  const productPath = product?.slug ? `/product/${product.slug}` : null;

  const image = item.image ? (
    <img
      src={item.image}
      alt={item.name}
      width="144"
      height="144"
      className="h-full w-full object-cover transition-transform duration-300 group-hover/item:scale-105 motion-reduce:transform-none motion-reduce:transition-none"
    />
  ) : (
    <div className="flex h-full w-full items-center justify-center text-text-secondary">
      <ImageIcon className="h-8 w-8" aria-hidden="true" />
    </div>
  );
  const imageClass =
    "block aspect-square overflow-hidden rounded-xl border border-border-soft bg-background-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";

  return (
    <article className="group/item grid grid-cols-[5rem_minmax(0,1fr)] items-start gap-x-3 gap-y-4 rounded-card border border-border-soft bg-background p-3.5 shadow-sm transition-[border-color,box-shadow] duration-200 hover:border-primary/25 hover:shadow-soft motion-reduce:transition-none sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-x-5 sm:p-5">
      {productPath ? (
        <Link to={productPath} aria-label={`View ${item.name}`} className={imageClass}>
          {image}
        </Link>
      ) : (
        <div className={imageClass}>{image}</div>
      )}

      <div className="min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            {productPath ? (
              <Link
                to={productPath}
                className="inline-block max-w-full rounded font-heading text-base font-bold leading-snug text-text transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 sm:text-lg"
              >
                <span className="line-clamp-2">{item.name}</span>
              </Link>
            ) : (
              <h3 className="line-clamp-2 font-heading text-base font-bold leading-snug text-text sm:text-lg">
                {item.name}
              </h3>
            )}
            {productMeta && (
              <p className="mt-1 text-xs leading-5 text-text-secondary sm:text-sm">{productMeta}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove ${item.name} from cart`}
            title="Remove item"
            className="-mt-1 inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-button px-2 text-xs font-semibold text-text-secondary transition-colors hover:bg-error-soft hover:text-destructive active:bg-error-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/30 motion-reduce:transition-none"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Remove</span>
          </button>
        </div>
        <p className="mt-2 text-sm font-bold tabular-nums text-primary sm:text-base">
          {formatNaira(item.price)}
          <span className="ml-1 text-xs font-normal text-text-secondary">/ item</span>
        </p>
        {hasKnownStock && (
          <div
            className={`mt-2 inline-flex max-w-full items-center gap-1.5 rounded-chip px-2.5 py-1 text-[11px] font-semibold ${
              isSoldOut
                ? "bg-error-soft text-destructive"
                : isLowStock
                  ? "bg-accent-soft text-primary"
                  : "bg-success-soft text-success"
            }`}
          >
            {isSoldOut || isLowStock ? (
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>
              {isSoldOut
                ? "Currently unavailable"
                : isLowStock
                  ? `Only ${available} left`
                  : "In stock"}
            </span>
          </div>
        )}
      </div>

      <div className="col-span-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-border-soft pt-3 sm:pl-[8.25rem]">
        <div
          role="group"
          aria-label={`Quantity of ${item.name}`}
          className="inline-flex shrink-0 items-center rounded-button border border-border bg-background-soft p-0.5"
        >
          <button
            type="button"
            onClick={onDecrease}
            disabled={item.quantity <= 1}
            aria-label={`Decrease quantity of ${item.name}`}
            className={quantityButton}
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>
          <span
            aria-live="polite"
            aria-atomic="true"
            className="min-w-8 px-1 text-center text-sm font-bold tabular-nums text-text"
          >
            {item.quantity}
          </span>
          <button
            type="button"
            onClick={onIncrease}
            disabled={!canIncrease || isSoldOut}
            aria-label={`Increase quantity of ${item.name}`}
            className={quantityButton}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="ml-auto min-w-0 text-right">
          <p className="text-xs font-medium text-text-secondary">Item total</p>
          <p
            className="break-words font-heading text-lg font-bold tabular-nums text-text sm:text-xl"
            aria-live="polite"
            aria-atomic="true"
          >
            {formatNaira(item.price * item.quantity)}
          </p>
        </div>
      </div>
    </article>
  );
};

const CartPage = () => {
  const dispatch = useAppDispatch();
  const { items } = useAppSelector((state) => state.cart);
  const { data: publicSettings = {} } = usePublicSettings();

  const { data: recommendationPool = [] } = useQuery({
    queryKey: ["products", "cart-recommendations"],
    queryFn: async () => {
      const response = await api.get("/products", {
        params: { sort: "popular", limit: 12 },
      });
      return response.data.data;
    },
    enabled: items.length > 0,
  });

  const cartProductIds = new Set(items.map(getCartItemProductId));
  const recommendations = recommendationPool
    .filter((product) => !cartProductIds.has(product._id) && product.stock > 0)
    .slice(0, 4);
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const vatRateBasisPoints = configuredVatRateBasisPoints(publicSettings.vat_rate_basis_points);
  const estimatedVat = calculateVatKobo({ subtotalKobo: subtotal, vatRateBasisPoints });
  const estimatedTotal = subtotal + estimatedVat;

  if (items.length === 0) {
    return (
      <main className="bg-background-soft px-3 py-10 sm:px-4 sm:py-16">
        <div className="mx-auto flex min-h-112 w-full max-w-2xl flex-col items-center justify-center rounded-card border border-border-soft bg-background px-5 py-12 text-center shadow-soft sm:px-10">
          <div className="relative flex h-24 w-24 items-center justify-center rounded-full border border-primary/15 bg-accent-soft text-primary">
            <div
              aria-hidden="true"
              className="absolute inset-2 rounded-full border border-primary/10"
            />
            <ShoppingBag className="relative h-10 w-10" aria-hidden="true" />
          </div>
          <h1 className="mt-6 font-heading text-3xl font-bold tracking-tight text-text sm:text-4xl">
            Your cart is empty
          </h1>
          <p className="mt-3 max-w-md text-sm leading-6 text-text-secondary sm:text-base">
            Discover your favourites and add something delicious to your cart.
          </p>
          <Link to="/shop" className={`${primaryButton} mt-7 max-w-xs`}>
            Browse the shop
            <ArrowRight
              className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none motion-reduce:transition-none"
              aria-hidden="true"
            />
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="bg-background-soft px-3 py-7 sm:px-4 sm:py-10 lg:py-14">
      <div className="mx-auto w-full max-w-7xl">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-4 border-b border-border-soft pb-6 sm:mb-8 sm:pb-7">
          <div className="flex items-center gap-3 sm:gap-5">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-card border border-primary/15 bg-accent-soft text-primary sm:h-18 sm:w-18">
              <ShoppingBag className="h-7 w-7 sm:h-9 sm:w-9" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
                Nriju shop
              </p>
              <h1 className="mt-1 font-heading text-3xl font-bold leading-tight tracking-tight text-text sm:text-5xl">
                Your cart
              </h1>
              <p className="mt-1.5 text-sm text-text-secondary">
                Review your selections before checkout.
              </p>
            </div>
          </div>
          <Link to="/shop" className={`${secondaryButton} hidden sm:inline-flex`}>
            <ChevronLeft
              className="h-4 w-4 transition-transform group-hover:-translate-x-0.5 motion-reduce:transform-none motion-reduce:transition-none"
              aria-hidden="true"
            />
            Continue shopping
          </Link>
        </header>

        <div className="grid gap-7 lg:grid-cols-[minmax(0,1.65fr)_minmax(20rem,0.9fr)] lg:items-start xl:gap-10">
          <section aria-labelledby="cart-items-title" className="min-w-0">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h2
                  id="cart-items-title"
                  className="font-heading text-lg font-bold text-text sm:text-xl"
                >
                  Your selections
                </h2>
                <span
                  aria-live="polite"
                  className="rounded-chip border border-border bg-background px-2.5 py-1 text-xs font-semibold tabular-nums text-text-secondary"
                >
                  {itemCount} item{itemCount === 1 ? "" : "s"}
                </span>
              </div>
              <a
                href="#order-summary"
                className="inline-flex min-h-11 items-center gap-1 rounded-button px-2 text-xs font-bold text-primary transition-colors hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 lg:hidden"
              >
                Order summary <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
            <ul className="space-y-3 sm:space-y-4">
              {items.map((item) => {
                const productId = getCartItemProductId(item);
                return (
                  <li key={productId}>
                    <CartLineItem
                      item={item}
                      onDecrease={() => dispatch(changeQuantity(productId, item.quantity - 1))}
                      onIncrease={() => dispatch(changeQuantity(productId, item.quantity + 1))}
                      onRemove={() => dispatch(deleteItem(productId))}
                    />
                  </li>
                );
              })}
            </ul>

            <Link to="/shop" className={`${secondaryButton} mt-5 w-full sm:hidden`}>
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Continue shopping
            </Link>
          </section>

          <aside
            id="order-summary"
            aria-labelledby="order-summary-title"
            className="scroll-mt-28 rounded-card border border-border-soft bg-background shadow-soft lg:sticky lg:top-24"
          >
            <header className="relative overflow-hidden rounded-t-[15px] bg-primary p-5 text-on-accent sm:p-6">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full border-[28px] border-white/5"
              />
              <div className="relative flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/10">
                  <ShoppingBag className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="order-summary-title"
                    className="font-heading text-xl font-bold leading-tight sm:text-2xl"
                  >
                    Order summary
                  </h2>
                  <p className="mt-1 text-xs text-on-accent/85">
                    Review your costs before checkout
                  </p>
                </div>
              </div>
            </header>

            <div className="p-4 sm:p-6">
              <dl className="space-y-3.5 text-sm">
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-text-secondary">
                    Subtotal ({itemCount} item{itemCount === 1 ? "" : "s"})
                  </dt>
                  <dd className="text-right font-semibold tabular-nums text-text">
                    {formatNaira(subtotal)}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-text-secondary">Delivery</dt>
                  <dd className="text-right text-xs font-semibold text-text-secondary sm:text-sm">
                    Calculated at checkout
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-text-secondary">
                    VAT ({formatVatRate(vatRateBasisPoints)}%)
                  </dt>
                  <dd className="text-right font-semibold tabular-nums text-text">
                    {formatNaira(estimatedVat)}
                  </dd>
                </div>
              </dl>

              <div className="mt-5 space-y-3 rounded-xl border border-border-soft bg-background-soft p-3.5">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-button bg-accent-soft text-primary">
                    <Truck className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-text">Delivery to your address</p>
                    <p className="mt-0.5 text-xs leading-5 text-text-secondary">
                      Choose an available delivery method at checkout.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3 border-t border-border-soft pt-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-button bg-accent-soft text-primary">
                    <Store className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-text">Free pickup</p>
                    <p className="mt-0.5 text-xs leading-5 text-text-secondary">
                      Collect from an available Nriju pickup location.
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-5 rounded-card border border-primary/15 bg-accent-soft p-4">
                <p className="text-sm font-semibold text-text-secondary">Estimated total</p>
                <p
                  className="mt-1 break-words font-heading text-3xl font-bold tracking-tight tabular-nums text-text sm:text-4xl"
                  aria-live="polite"
                  aria-atomic="true"
                >
                  {formatNaira(estimatedTotal)}
                </p>
                <p className="mt-2 text-xs leading-5 text-text-secondary">
                  Excludes delivery fees and applicable discounts.
                </p>
              </div>
              <Link to="/checkout" className={`${primaryButton} mt-4 min-h-13`}>
                Proceed to checkout
                <ArrowRight
                  className="h-5 w-5 transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none motion-reduce:transition-none"
                  aria-hidden="true"
                />
              </Link>
              <ul className="mt-5 space-y-3 border-t border-border-soft pt-4 text-xs leading-5 text-text-secondary">
                <li className="flex items-start gap-2.5">
                  <ShieldCheck
                    className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  Secure, encrypted payment at checkout
                </li>
                <li className="flex items-start gap-2.5">
                  <PackageCheck
                    className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  Delivery and pickup options confirmed before payment
                </li>
              </ul>
            </div>
          </aside>
        </div>

        {recommendations.length > 0 ? (
          <section
            aria-labelledby="cart-recommendations-title"
            className="mt-12 rounded-card border border-border-soft bg-background p-4 shadow-sm sm:mt-16 sm:p-6 lg:p-8"
          >
            <div className="mb-5 flex flex-wrap items-end justify-between gap-4 sm:mb-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
                  A little extra
                </p>
                <h2
                  id="cart-recommendations-title"
                  className="mt-1 font-heading text-2xl font-bold text-text sm:text-3xl"
                >
                  Add to your order
                </h2>
              </div>
              <Link to="/shop" className={`${secondaryButton} shrink-0`}>
                View all
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-4 md:grid-cols-4">
              {recommendations.map((product) => (
                <ProductCard key={product._id} product={product} />
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </main>
  );
};

export default CartPage;
