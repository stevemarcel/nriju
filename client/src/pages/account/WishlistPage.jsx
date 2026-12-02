import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ChevronRight,
  ArrowUpDown,
  Check,
  CheckCircle2,
  Heart,
  ImageIcon,
  Loader2,
  Search,
  ShoppingBag,
  ShoppingCart,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAppSelector, useAppDispatch } from "../../store/store";
import { clearWishlist, toggleWishlist } from "../../slices/wishlistSlice";
import { addItem, getCartItemProductId } from "../../slices/cartSlice";
import AccountShell, { AccountPageHeader } from "../../components/account/AccountShell";
import Dropdown from "../../components/ui/Dropdown";
import { ConfirmModal } from "../../components/ui/ConfirmModal";
import { formatNaira } from "../../utils/formatMoney";

const SORT_OPTIONS = [
  { value: "recent", label: "Recently saved" },
  { value: "name", label: "Name: A–Z" },
  { value: "priceAsc", label: "Price: low to high" },
  { value: "priceDesc", label: "Price: high to low" },
];

const productIdOf = (product) => (typeof product === "string" ? product : product?._id);

const categoryNameOf = (product) => {
  // * Category.
  const category = product?.category;
  if (category && typeof category === "object") return category.name || "";
  // Older wishlist entries may contain a bare MongoDB ObjectId.
  return typeof category === "string" && !/^[a-f0-9]{24}$/i.test(category) ? category : "";
};

const hasPrice = (product) =>
  product?.price != null &&
  product.price !== "" &&
  Number.isSafeInteger(Number(product.price)) &&
  Number(product.price) >= 0;

const stockOf = (product) => {
  if (product?.stock == null || product.stock === "") return null;
  // * Stock.
  const stock = Number(product.stock);
  return Number.isFinite(stock) ? Math.max(0, stock) : null;
};

const WishlistImage = ({ src, name }) => {
  // * Failed state.
  const [failed, setFailed] = useState(false);
  return src && !failed ? (
    <img
      src={src}
      alt={name}
      loading="lazy"
      decoding="async"
      width="400"
      height="400"
      onError={() => setFailed(true)}
      className="h-full w-full object-cover transition-transform duration-300 group-hover/card:scale-105 motion-reduce:transform-none motion-reduce:transition-none"
    />
  ) : (
    <div className="flex h-full w-full items-center justify-center text-text-secondary">
      <ImageIcon className="h-9 w-9 sm:h-12 sm:w-12" aria-hidden="true" />
    </div>
  );
};

const WishlistCard = ({ product, quantity, pending, busy, onAdd, onRemove }) => {
  // * Saved product metadata, availability, rating and image presentation.
  const isLegacy = typeof product === "string";
  const name = product?.name || "Saved product";
  const category = categoryNameOf(product);
  const path = product?.slug ? `/product/${product.slug}` : null;
  const stock = stockOf(product);
  const soldOut = product?.isActive === false || (stock !== null && stock <= 0);
  const lowStock = !soldOut && stock !== null && stock <= 10;
  const canAdd =
    !isLegacy &&
    Boolean(productIdOf(product)) &&
    Boolean(product?.name) &&
    hasPrice(product) &&
    !soldOut &&
    stock !== null &&
    stock > 0;
  const rating = Number(product?.averageRating);
  const reviewCount = Number(product?.reviewCount);
  const src = product?.images?.[0];
  const imageClass = `block aspect-square overflow-hidden rounded-xl border border-border-soft bg-background-soft nr-focus`;
  const image = <WishlistImage key={src || "empty"} src={src} name={name} />;

  return (
    <article className="group/card flex h-full min-w-0 flex-col rounded-card border border-border-soft bg-background p-3.5 shadow-sm transition-[border-color,box-shadow] duration-200 nr-hover-border nr-hover-elevation motion-reduce:transition-none sm:p-4">
      {/* Saved product details */}
      <div className="grid grid-cols-[6rem_minmax(0,1fr)] items-start gap-3 sm:flex sm:flex-1 sm:flex-col sm:gap-4">
        {/* Product image */}
        <div className="relative min-w-0 sm:w-full">
          {path ? (
            <Link to={path} aria-label={`View ${name}`} className={imageClass}>
              {image}
            </Link>
          ) : (
            <div className={imageClass}>{image}</div>
          )}
          <span className="pointer-events-none absolute left-2 top-2 hidden items-center gap-1.5 rounded-chip border border-border-soft bg-background px-2.5 py-1.5 text-xs font-semibold text-primary shadow-sm sm:inline-flex">
            <Heart className="h-3.5 w-3.5 fill-primary" aria-hidden="true" />
            Saved
          </span>
        </div>
        <div className="flex min-w-0 flex-col sm:flex-1 sm:w-full">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            {category ? (
              <span className="max-w-full truncate rounded-chip bg-accent-soft px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-primary sm:text-xs">
                {category}
              </span>
            ) : (
              <span className="text-xs font-medium text-text-secondary">Saved item</span>
            )}
            {rating > 0 && (
              <span
                className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-text"
                aria-label={`${Math.min(rating, 5).toFixed(1)} out of 5 stars${reviewCount > 0 ? ` from ${reviewCount} reviews` : ""}`}
              >
                <Star className="h-3.5 w-3.5 fill-secondary text-secondary" aria-hidden="true" />
                {Math.min(rating, 5).toFixed(1)}
                {reviewCount > 0 && (
                  <span className="font-normal text-text-secondary">({reviewCount})</span>
                )}
              </span>
            )}
          </div>
          <h3 className="mt-2 min-w-0 font-heading text-base font-bold leading-snug text-text sm:text-lg">
            {path ? (
              <Link
                to={path}
                className="inline-block max-w-full rounded transition-colors nr-hover-text nr-focus"
              >
                <span className="line-clamp-2">{name}</span>
              </Link>
            ) : (
              <span className="line-clamp-2">{name}</span>
            )}
          </h3>
          {/* Selling price */}
          <div className="mt-2 flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
            {hasPrice(product) ? (
              <span className="font-heading text-lg font-bold tabular-nums text-primary sm:text-2xl">
                {formatNaira(Number(product.price))}
              </span>
            ) : (
              <span className="text-sm font-semibold text-text-secondary">Price unavailable</span>
            )}
            {product?.unit && <span className="text-xs text-text-secondary">/ {product.unit}</span>}
          </div>
          {/* Stock and rating */}
          <div className="mt-2 flex flex-wrap items-center gap-1.5 sm:mt-3">
            {soldOut ? (
              <span className="rounded-chip bg-error-soft px-2.5 py-1 text-xs font-semibold text-destructive">
                Currently unavailable
              </span>
            ) : lowStock ? (
              <span className="rounded-chip bg-accent-soft px-2.5 py-1 text-xs font-semibold text-primary">
                Only {stock} left
              </span>
            ) : stock !== null ? (
              <span className="inline-flex items-center gap-1 rounded-chip bg-success-soft px-2.5 py-1 text-xs font-semibold text-success">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> In stock
              </span>
            ) : (
              <span className="text-xs text-text-secondary">Check availability in shop</span>
            )}
            {quantity > 0 && (
              <span className="inline-flex items-center gap-1 rounded-chip bg-success-soft px-2.5 py-1 text-xs font-semibold text-success">
                <Check className="h-3.5 w-3.5" aria-hidden="true" /> {quantity} in cart
              </span>
            )}
          </div>
          {isLegacy && (
            <p className="mt-2 text-xs leading-5 text-text-secondary">
              This saved item has no product details. Find it again in the shop.
            </p>
          )}
        </div>
      </div>
      {/* Saved product actions */}
      <div className="mt-4 flex items-center gap-2 border-t border-border-soft pt-3 sm:mt-5">
        {pending ? (
          <button type="button" disabled className="btn-primary flex-1">
            <Loader2
              className="h-4 w-4 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />{" "}
            Adding…
          </button>
        ) : quantity > 0 ? (
          <Link to="/cart" className="btn-outline min-w-0 flex-1">
            <ShoppingCart className="h-4 w-4 shrink-0" aria-hidden="true" /> View cart{" "}
            <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        ) : canAdd ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => onAdd(product)}
            className="btn-primary min-w-0 flex-1 cursor-pointer"
          >
            <ShoppingBag className="h-4 w-4 shrink-0" aria-hidden="true" /> Add to cart
          </button>
        ) : path ? (
          <Link to={path} className="btn-outline min-w-0 flex-1">
            <span>{soldOut ? "View product" : "Check availability"}</span>
            <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        ) : (
          <Link to="/shop" className="btn-outline min-w-0 flex-1">
            Browse shop <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        )}
        <button
          type="button"
          onClick={() => onRemove(product)}
          aria-label={`Remove ${name} from wishlist`}
          title="Remove from wishlist"
          className="btn-danger min-w-11 shrink-0 px-3"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
};

const WishlistPage = () => {
  // * Wishlist and cart state.
  const dispatch = useAppDispatch();
  const { items: wishlist } = useAppSelector((state) => state.wishlist);
  const { items: cartItems } = useAppSelector((state) => state.cart);
  // * Wishlist filters, clear confirmation and pending cart action.
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("recent");
  const [confirmClear, setConfirmClear] = useState(false);
  const [pendingId, setPendingId] = useState(null);
  // * Prevent overlapping add-to-cart requests.
  const addLock = useRef(false);

  // * Saved count and filtered wishlist results.
  const savedCount = wishlist.length;
  const searchTerm = search.trim().toLowerCase();
  const visibleProducts = wishlist.filter((product) => {
    const searchable =
      `${product?.name || "Saved product"} ${categoryNameOf(product)} ${product?.unit || ""}`.toLowerCase();
    return !searchTerm || searchable.includes(searchTerm);
  });
  if (sort === "recent") {
    visibleProducts.reverse();
  } else if (sort === "name") {
    visibleProducts.sort((a, b) =>
      (a?.name || "Saved product").localeCompare(b?.name || "Saved product"),
    );
  } else {
    visibleProducts.sort((a, b) => {
      if (!hasPrice(a)) return hasPrice(b) ? 1 : 0;
      if (!hasPrice(b)) return -1;
      return sort === "priceAsc"
        ? Number(a.price) - Number(b.price)
        : Number(b.price) - Number(a.price);
    });
  }
  // * Cart quantities indexed by product, saved in cart.
  const cartQuantities = new Map(
    cartItems.map((item) => [getCartItemProductId(item), item.quantity]),
  );
  const savedInCart = wishlist.filter(
    (product) => (cartQuantities.get(productIdOf(product)) || 0) > 0,
  ).length;

  // ---

  // ? Remove a saved product.
  const handleRemove = (product) => {
    dispatch(toggleWishlist(product));
    toast.success("Removed from your wishlist.");
  };

  // ? Add an available saved product without overlapping requests.
  const handleAddToCart = async (product) => {
    const id = productIdOf(product);
    if (!id || addLock.current || (cartQuantities.get(id) || 0) > 0) return;
    if (!hasPrice(product) || product.isActive === false || !(stockOf(product) > 0)) return;
    addLock.current = true;
    setPendingId(id);
    try {
      const result = dispatch(
        addItem({
          product,
          productId: id,
          categoryId:
            typeof product.category === "object" ? product.category?._id : product.category,
          quantity: 1,
        }),
      );
      // addItem returns a thunk promise for server carts and an action for guest carts.
      if (typeof result?.unwrap === "function") await result.unwrap();
      else await result;
      toast.success("Added to your cart.");
    } catch {
      // Server-cart rejections already show feedback and roll back in cartSlice.
      // Do not show a success message or remove the saved item on failure.
    } finally {
      addLock.current = false;
      setPendingId(null);
    }
  };

  // ? Clear the confirmed wishlist and reset filters.
  const handleClear = () => {
    dispatch(clearWishlist());
    setConfirmClear(false);
    setSearch("");
    setSort("recent");
    toast.success("Your wishlist has been cleared.");
  };

  return (
    <AccountShell>
      {/* Wishlist heading */}
      <AccountPageHeader
        icon={Heart}
        eyebrow="Your favourites"
        title="Your wishlist"
        description="Keep the products you love close, and shop them whenever you are ready."
        actions={
          savedCount > 0 && (
            <Link to="/cart" className="btn-primary">
              <ShoppingCart className="h-4 w-4" aria-hidden="true" /> View cart{" "}
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          )
        }
      >
        <div className="mt-3 flex flex-wrap items-center gap-2" aria-live="polite">
          <span className="rounded-chip bg-accent-soft px-3 py-1.5 text-xs font-bold text-primary">
            {savedCount} {savedCount === 1 ? "item" : "items"} saved
          </span>
          {savedInCart > 0 && (
            <span className="rounded-chip bg-success-soft px-3 py-1.5 text-xs font-semibold text-success">
              {savedInCart} already in cart
            </span>
          )}
        </div>
      </AccountPageHeader>
      {savedCount === 0 ? (
        <section
          aria-labelledby="wishlist-empty-title"
          className="overflow-hidden rounded-card border border-border-soft bg-background px-5 py-12 text-center shadow-soft sm:px-10 sm:py-20"
        >
          <div className="relative mx-auto flex h-28 w-28 items-center justify-center rounded-full bg-accent-soft sm:h-32 sm:w-32">
            <div
              className="absolute inset-2 rounded-full border border-primary/15"
              aria-hidden="true"
            />
            <Heart className="h-14 w-14 text-primary sm:h-16 sm:w-16" aria-hidden="true" />
            <span className="absolute -bottom-1 -right-1 flex h-11 w-11 items-center justify-center rounded-full border-4 border-background bg-primary text-on-accent">
              <ShoppingBag className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <h2
            id="wishlist-empty-title"
            className="mt-7 font-heading text-2xl font-bold text-text sm:text-3xl"
          >
            Your wishlist is empty
          </h2>
          <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-text-secondary sm:text-base">
            Found something you love? Tap the heart on any product to save it here and come back to
            it whenever you like.
          </p>
          <Link to="/shop" className="group btn-primary mt-6 w-full sm:w-auto sm:px-6">
            <ShoppingBag className="h-4 w-4" aria-hidden="true" /> Explore the shop{" "}
            <ChevronRight
              className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none"
              aria-hidden="true"
            />
          </Link>
        </section>
      ) : (
        <section aria-labelledby="saved-products-title">
          {/* Search and sort controls */}
          <div className="mb-5 flex flex-col gap-4 rounded-card border border-border-soft bg-background p-4 shadow-sm sm:p-5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 id="saved-products-title" className="font-heading text-xl font-bold text-text">
                Saved products
              </h2>
              <p className="mt-1 text-xs text-text-secondary" aria-live="polite">
                Showing {visibleProducts.length} of {savedCount} saved{" "}
                {savedCount === 1 ? "item" : "items"}
              </p>
            </div>
            <div className="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:items-center lg:w-auto">
              <div className="relative min-w-0 flex-1 sm:min-w-44 lg:w-60">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  aria-label="Search saved products"
                  placeholder="Search your wishlist"
                  className="min-h-11 w-full rounded-button border border-border bg-background-soft py-2 pl-9 pr-9 text-sm text-text outline-none transition-colors placeholder:text-text-secondary focus:border-primary/40 focus:ring-2 focus:ring-primary/20 [&::-webkit-search-cancel-button]:hidden"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    aria-label="Clear search"
                    className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-button text-text-secondary nr-hover-tint nr-hover-text nr-focus"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              <div className="w-full shrink-0 sm:w-48">
                <Dropdown
                  color="surface"
                  fullWidth
                  portal
                  openOnHover={false}
                  align="right"
                  ariaLabel="Sort saved products"
                  menuRole="menu"
                  triggerClassName={`min-h-11 rounded-button gap-2 nr-focus`}
                  trigger={
                    <>
                      <ArrowUpDown className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">
                        {SORT_OPTIONS.find((option) => option.value === sort)?.label}
                      </span>
                    </>
                  }
                >
                  {SORT_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      role="menuitemradio"
                      aria-checked={sort === option.value}
                      onClick={() => setSort(option.value)}
                      className={`flex min-h-10 w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors nr-hover-tint focus-visible:bg-accent-soft focus-visible:outline-none ${sort === option.value ? "bg-accent-soft font-semibold text-primary" : "text-text"}`}
                    >
                      {option.label}
                      {sort === option.value && (
                        <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  ))}
                </Dropdown>
              </div>
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="btn-danger min-w-11 shrink-0 px-3 w-full sm:w-auto"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" /> Clear all
              </button>
            </div>
          </div>
          {visibleProducts.length > 0 ? (
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 xl:grid-cols-3 lg:gap-5">
              {visibleProducts.map((product) => {
                const id = productIdOf(product);
                return (
                  <li key={id} className="min-w-0">
                    <WishlistCard
                      product={product}
                      quantity={cartQuantities.get(id) || 0}
                      pending={pendingId === id}
                      busy={pendingId !== null}
                      onAdd={handleAddToCart}
                      onRemove={handleRemove}
                    />
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="rounded-card border border-border-soft bg-background px-5 py-12 text-center shadow-sm sm:py-16">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-accent-soft text-primary">
                <Search className="h-8 w-8" aria-hidden="true" />
              </div>
              <h3 className="mt-5 font-heading text-xl font-bold text-text">
                No matching products
              </h3>
              <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-text-secondary">
                Try another product name or category to find your saved items.
              </p>
              <button type="button" onClick={() => setSearch("")} className="btn-outline mt-5">
                Clear search
              </button>
            </div>
          )}
          {/* Shopping shortcut */}
          <div className="mt-7 flex flex-col items-start justify-between gap-4 rounded-card border border-border-soft bg-background p-5 shadow-sm sm:flex-row sm:items-center sm:p-6">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-primary">
                <Heart className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="font-heading text-base font-bold text-text">
                  Discover more favourites
                </p>
                <p className="mt-1 text-sm text-text-secondary">
                  Explore the shop and save something new for later.
                </p>
              </div>
            </div>
            <Link to="/shop" className="btn-outline w-full shrink-0 sm:w-auto">
              Explore the shop <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      )}

      {/* Clear wishlist confirmation */}
      <ConfirmModal
        open={confirmClear}
        title="Clear your wishlist?"
        description={`This will remove all ${savedCount} saved ${savedCount === 1 ? "product" : "products"} from your wishlist, including any hidden by search. Items already in your cart will not be affected.`}
        confirmLabel="Clear wishlist"
        variant="destructive"
        onCancel={() => setConfirmClear(false)}
        onConfirm={handleClear}
      />
    </AccountShell>
  );
};

export default WishlistPage;
