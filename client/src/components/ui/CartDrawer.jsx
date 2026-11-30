import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  ChevronRight,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  X,
} from "lucide-react";
import { useAppSelector, useAppDispatch } from "../../store/store";
import { setCartDrawer } from "../../slices/uiSlice";
import { changeQuantity, deleteItem, getCartItemProductId } from "../../slices/cartSlice";
import usePageScrollLock from "../../hooks/usePageScrollLock";
import { formatNaira } from "../../utils/formatMoney";

const quantityButton =
  "inline-flex h-11 w-10 shrink-0 cursor-pointer items-center justify-center rounded-button text-text-secondary transition-colors hover:bg-accent-soft hover:text-primary active:bg-accent-soft focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-text-secondary motion-reduce:transition-none";

const primaryButton =
  "group inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-button bg-primary px-4 py-3 text-sm font-bold text-on-accent shadow-sm transition-all hover:opacity-90 hover:shadow-soft active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transform-none motion-reduce:transition-none";

const CartDrawerItem = ({ item, onDecrease, onIncrease, onRemove, onClose }) => {
  const product = item.product && typeof item.product === "object" ? item.product : null;
  const category = product?.category;
  const categoryName = category && typeof category === "object" ? category.name : "";
  const meta = [categoryName, item.unit].filter(Boolean).join(" / ");
  // Match CartPage's stock handling; older guest carts may not have stock data.
  const available = item.maxAvailable > 0 ? item.maxAvailable : product?.stock;
  const hasKnownStock = available != null && available !== "" && Number.isFinite(Number(available));
  const soldOut = hasKnownStock && Number(available) <= 0;
  const canIncrease = !hasKnownStock || item.quantity < Number(available);
  const lowStock = hasKnownStock && Number(available) > 0 && Number(available) <= 10;
  const productPath = product?.slug ? `/product/${product.slug}` : null;

  return (
    <article className="group/card rounded-card border border-border-soft bg-background p-3 shadow-sm transition-[border-color,box-shadow] duration-200 hover:border-primary/25 hover:shadow-soft motion-reduce:transition-none sm:p-4">
      <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-start gap-3 sm:grid-cols-[5rem_minmax(0,1fr)]">
        <div className="aspect-square overflow-hidden rounded-xl border border-border-soft bg-background-soft">
          {item.image ? (
            <img
              src={item.image}
              alt={item.name}
              width="80"
              height="80"
              className="h-full w-full object-cover transition-transform duration-300 group-hover/card:scale-105 motion-reduce:transform-none motion-reduce:transition-none"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-text-muted">
              <ShoppingBag className="h-6 w-6" aria-hidden="true" />
            </div>
          )}
        </div>

        <div className="min-w-0">
          <div className="flex items-start justify-between gap-1">
            <div className="min-w-0 pt-0.5">
              {productPath ? (
                <Link
                  to={productPath}
                  onClick={onClose}
                  className="block rounded font-heading text-sm font-bold leading-snug text-text transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 sm:text-base"
                >
                  <span className="line-clamp-2">{item.name}</span>
                </Link>
              ) : (
                <h3 className="line-clamp-2 font-heading text-sm font-bold leading-snug text-text sm:text-base">
                  {item.name}
                </h3>
              )}
              {meta && <p className="mt-1 truncate text-xs text-text-secondary">{meta}</p>}
            </div>

            <button
              type="button"
              onClick={onRemove}
              aria-label={`Remove ${item.name} from cart`}
              title="Remove item"
              className="-mr-1 -mt-1 inline-flex h-11 w-10 shrink-0 cursor-pointer items-center justify-center rounded-button text-text-secondary transition-colors hover:bg-error-soft hover:text-destructive active:bg-error-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/30 motion-reduce:transition-none"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <p className="mt-1.5 text-sm font-bold tabular-nums text-primary">
            {formatNaira(item.price)}
            <span className="ml-1 text-xs font-normal text-text-secondary">/ item</span>
          </p>
          {(soldOut || lowStock) && (
            <p
              className={`mt-1 text-xs font-semibold ${soldOut ? "text-destructive" : "text-primary"}`}
            >
              {soldOut ? "Currently unavailable" : `Only ${available} left`}
            </p>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-border-soft pt-3">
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
            disabled={!canIncrease || soldOut}
            aria-label={`Increase quantity of ${item.name}`}
            className={quantityButton}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="ml-auto min-w-0 text-right">
          <p className="text-[11px] font-medium text-text-secondary">Item total</p>
          <p className="break-all font-heading text-base font-bold tabular-nums text-text sm:text-lg">
            {formatNaira(item.price * item.quantity)}
          </p>
        </div>
      </div>
    </article>
  );
};

const CartDrawer = () => {
  const dispatch = useAppDispatch();
  const { cartDrawerOpen } = useAppSelector((s) => s.ui);
  const { items } = useAppSelector((s) => s.cart);
  const dialogRef = useRef(null);

  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const closeDrawer = () => dispatch(setCartDrawer(false));

  usePageScrollLock(cartDrawerOpen);

  // Keep keyboard focus in the drawer and restore it when the drawer closes.
  // A portal avoids covering the application's existing Sonner notifications
  // with the browser's native dialog top layer.
  useEffect(() => {
    if (!cartDrawerOpen) return undefined;
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    const previousFocus = document.activeElement;
    const getFocusable = () =>
      Array.from(dialog.querySelectorAll('a[href], button:not([disabled]), [tabindex="0"]')).filter(
        (element) => element.getClientRects().length > 0,
      );

    dialog.querySelector("[data-cart-close]")?.focus({ preventScroll: true });

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        dispatch(setCartDrawer(false));
        return;
      }
      if (event.key !== "Tab") return;

      const focusable = getFocusable();
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first) {
        event.preventDefault();
        dialog.focus({ preventScroll: true });
        return;
      }
      if (!dialog.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [cartDrawerOpen, dispatch]);

  if (!cartDrawerOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[70]">
      <div
        aria-hidden="true"
        onClick={closeDrawer}
        className="absolute inset-0 bg-black/45 backdrop-blur-[2px] transition-opacity duration-300 starting:opacity-0 motion-reduce:transition-none"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-drawer-title"
        tabIndex={-1}
        className="absolute inset-y-0 right-0 h-full w-full max-w-md overflow-clip bg-background-soft text-text shadow-2xl outline-none transition-[translate,opacity] duration-300 ease-out starting:translate-x-full starting:opacity-0 motion-reduce:transition-none motion-reduce:starting:translate-x-0 motion-reduce:starting:opacity-100 sm:rounded-l-[20px]"
      >
        <div className="flex h-full min-h-0 flex-col overflow-clip">
          <header className="relative shrink-0 overflow-hidden bg-primary px-4 pb-5 pt-[max(1.25rem,env(safe-area-inset-top))] text-on-accent sm:px-6">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full border-[28px] border-white/5"
            />
            <div className="relative flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10">
                <ShoppingBag className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <h2
                  id="cart-drawer-title"
                  className="font-heading text-2xl font-bold leading-tight tracking-tight"
                >
                  Your cart
                </h2>
                <p className="mt-1 text-xs text-on-accent/85" aria-live="polite">
                  {itemCount === 0
                    ? "Ready for your favourites"
                    : `${itemCount} item${itemCount === 1 ? "" : "s"} in your cart`}
                </p>
              </div>
              <button
                type="button"
                onClick={closeDrawer}
                data-cart-close
                aria-label="Close cart"
                className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-white/10 text-on-accent transition-colors hover:bg-white/20 active:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white motion-reduce:transition-none"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
            {items.length === 0 ? (
              <div className="flex h-full min-h-72 flex-col items-center justify-center px-2 py-6 text-center">
                <div className="relative mb-6 flex h-24 w-24 items-center justify-center rounded-full border border-primary/15 bg-accent-soft text-primary">
                  <div
                    className="absolute inset-2 rounded-full border border-primary/10"
                    aria-hidden="true"
                  />
                  <ShoppingBag className="relative h-10 w-10" aria-hidden="true" />
                </div>
                <h3 className="font-heading text-2xl font-bold tracking-tight text-text">
                  Your cart is empty
                </h3>
                <p className="mt-3 max-w-64 text-sm leading-6 text-text-secondary">
                  Discover your favourites and add something delicious to your cart.
                </p>
                <Link to="/shop" onClick={closeDrawer} className={`${primaryButton} mt-6 max-w-64`}>
                  Browse the shop
                  <ArrowRight
                    className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none motion-reduce:transition-none"
                    aria-hidden="true"
                  />
                </Link>
              </div>
            ) : (
              <section aria-label="Cart items">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-text-secondary">
                    Your selections
                  </h3>
                  <span className="rounded-chip border border-border-soft bg-background px-2.5 py-1 text-xs font-semibold tabular-nums text-text-secondary">
                    {items.length} product{items.length === 1 ? "" : "s"}
                  </span>
                </div>
                <ul className="space-y-3">
                  {items.map((item) => {
                    const productId = getCartItemProductId(item);
                    return (
                      <li key={productId}>
                        <CartDrawerItem
                          item={item}
                          onDecrease={() =>
                            dispatch(changeQuantity(productId, Math.max(1, item.quantity - 1)))
                          }
                          onIncrease={() => dispatch(changeQuantity(productId, item.quantity + 1))}
                          onRemove={() => dispatch(deleteItem(productId))}
                          onClose={closeDrawer}
                        />
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>

          {items.length > 0 && (
            <footer className="relative shrink-0 space-y-3 border-t border-border-soft bg-background px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-8px_28px_rgba(39,10,10,0.06)] sm:px-6 sm:pt-5">
              <div className="rounded-card border border-border-soft bg-background-soft p-3 sm:p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="text-sm font-semibold text-text-secondary">Subtotal</span>
                  <span
                    aria-live="polite"
                    aria-atomic="true"
                    className="ml-auto break-all text-right font-heading text-2xl font-bold tracking-tight tabular-nums text-text sm:text-3xl"
                  >
                    {formatNaira(total)}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-5 text-text-secondary">
                  Delivery, VAT and discounts are confirmed at checkout.
                </p>
              </div>
              <Link to="/cart" onClick={closeDrawer} className={primaryButton}>
                View cart &amp; checkout
                <ChevronRight
                  className="h-5 w-5 transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none motion-reduce:transition-none"
                  aria-hidden="true"
                />
              </Link>
              <button
                type="button"
                onClick={closeDrawer}
                className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-button border border-border bg-background px-4 text-sm font-semibold text-text-secondary transition-colors hover:border-primary/30 hover:bg-accent-soft hover:text-primary active:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 motion-reduce:transition-none"
              >
                Continue shopping
              </button>
              <div className="flex items-center justify-center gap-1.5 text-xs text-text-secondary">
                <ShieldCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                Secure checkout
              </div>
            </footer>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default CartDrawer;
