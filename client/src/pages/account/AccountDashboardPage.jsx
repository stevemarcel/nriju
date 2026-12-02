import { Link } from "react-router-dom";
import useAccountOrders from "../../hooks/useAccountOrders";
import {
  ChevronRight,
  Bell,
  Heart,
  LayoutDashboard,
  MapPin,
  Package,
  ShieldCheck,
  ShoppingBag,
  User,
} from "lucide-react";
import { useAppSelector } from "../../store/store";
import { useUnreadNotificationCount } from "../../hooks/useNotifications";
import { formatNaira } from "../../utils/formatMoney";
import AccountShell, {
  AccountPageHeader,
  AccountSection,
} from "../../components/account/AccountShell";

const ACTIVE_ORDER_STATUSES = [
  "pending",
  "confirmed",
  "preparing",
  "ready_for_delivery",
  "ready_for_pickup",
  "on_the_way",
];
const statusLabel = (status) =>
  ({
    ready_for_delivery: "Ready for delivery",
    ready_for_pickup: "Ready for pickup",
    on_the_way: "On the way",
    picked_up: "Picked up",
  })[status] || String(status || "").replaceAll("_", " ");
const AccountDashboardPage = () => {
  // * Signed-in account, wishlist.
  const user = useAppSelector((s) => s.auth.user);
  const wishlist = useAppSelector((s) => s.wishlist.items);
  // * Notification and order queries.
  const {
    data: unread,
    isError: unreadError,
    isPending: unreadPending,
  } = useUnreadNotificationCount(Boolean(user));
  const { data: ordersData, isPending, isError, refetch } = useAccountOrders(user?._id);
  // * Dashboard summaries, default address and saved-product preview.
  const orders = ordersData?.data || [];
  const active = orders.filter((order) => ACTIVE_ORDER_STATUSES.includes(order.status));
  const addresses = user?.addresses || [];
  const defaultAddress = addresses.find((a) => a.isDefault);
  const defaultAddressParts = defaultAddress
    ? [defaultAddress.line1, defaultAddress.line2, defaultAddress.city, defaultAddress.state]
    : [];
  const formattedDefaultAddress = defaultAddressParts.filter(Boolean).join(", ");
  const preview = wishlist.filter((p) => p && typeof p === "object" && p.slug).slice(0, 3);
  const stats = [
    {
      label: "Active orders",
      value: active.length,
      loading: isPending,
      failed: isError,
      icon: Package,
      to: "/account/orders?status=active",
    },
    {
      label: "Saved products",
      value: wishlist.length,
      icon: Heart,
      to: "/account/wishlist",
    },
    {
      label: "Unread updates",
      value: unread ?? 0,
      loading: unreadPending,
      failed: unreadError,
      icon: Bell,
      to: "/account/notifications?unread=1",
    },
  ];
  return (
    <AccountShell>
      {/* Account introduction */}
      <AccountPageHeader
        icon={LayoutDashboard}
        eyebrow="Your Nriju account"
        title={`Welcome${user?.name ? `, ${user.name.trim().split(/\s+/)[0]}` : ""}`}
        description="Keep track of your orders, favourites and delivery details from one place."
        actions={
          <Link to="/shop" className="btn-primary">
            <ShoppingBag className="h-4 w-4" aria-hidden="true" /> Shop now{" "}
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        }
      />
      {/* Account summary metrics */}
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        {stats.map(({ label, value, loading, failed, icon: Icon, to }) => (
          <Link
            key={label}
            to={to}
            className="group account-card transition-[border-color,box-shadow] nr-hover-border nr-hover-elevation nr-focus"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-primary">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <ChevronRight
                className="h-4 w-4 text-text-secondary group-hover:text-primary"
                aria-hidden="true"
              />
            </div>
            <p className="mt-4 font-heading text-3xl font-bold tabular-nums text-text">
              {loading ? (
                <span
                  className="nr-skeleton h-8 w-12 align-middle"
                  role="status"
                  aria-label={`Loading ${label.toLowerCase()}`}
                />
              ) : failed ? (
                <span className="text-sm font-semibold text-destructive">Unavailable</span>
              ) : (
                value
              )}
            </p>
            <p className="mt-1 text-sm font-medium text-text-secondary">{label}</p>
          </Link>
        ))}
      </div>
      <div className="space-y-6">
        {/* Active orders */}
        <AccountSection
          icon={Package}
          title="Active orders"
          description="Follow your current deliveries and collections."
          action={
            <Link to="/account/orders" className="btn-outline w-full sm:w-auto">
              View orders <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          }
        >
          {isPending ? (
            <div className="nr-skeleton block h-24 w-full rounded-xl" aria-label="Loading orders" />
          ) : isError ? (
            <div className="rounded-xl bg-background-soft p-4 text-sm text-text-secondary">
              Orders could not be loaded.{" "}
              <button
                type="button"
                onClick={() => refetch()}
                className="font-semibold text-primary underline"
              >
                Try again
              </button>
            </div>
          ) : active.length ? (
            <div className="space-y-3">
              {active.slice(0, 3).map((o) => (
                <Link
                  key={o._id}
                  to={`/account/orders?order=${encodeURIComponent(o._id)}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-soft bg-background-soft p-4 transition-colors nr-hover-border nr-hover-tint nr-focus"
                >
                  <div className="min-w-0">
                    <p className="wrap-break-word font-heading font-bold text-text">
                      {o.orderNumber}
                    </p>
                    <p className="mt-1 text-xs text-text-secondary">
                      {o.items?.reduce((sum, item) => sum + item.quantity, 0) || 0} items ·{" "}
                      {new Date(o.createdAt).toLocaleDateString("en-NG", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-heading font-bold text-text">{formatNaira(o.total)}</p>
                    <span className="mt-1 inline-block rounded-chip bg-accent-soft px-2.5 py-1 text-xs font-semibold capitalize text-primary">
                      {statusLabel(o.status)}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-border-soft bg-background-soft p-6 text-center">
              <Package className="mx-auto h-8 w-8 text-primary" aria-hidden="true" />
              <p className="mt-3 font-heading font-bold text-text">You're all caught up</p>
              <p className="mt-1 text-sm text-text-secondary">
                New orders will appear here once you place them.
              </p>
            </div>
          )}
        </AccountSection>
        <div className="grid gap-5 xl:grid-cols-2">
          {/* Personal details */}
          <AccountSection
            className="flex h-full flex-col"
            icon={User}
            title="Personal details"
            description="Keep your contact information up to date."
          >
            <p className="wrap-break-word font-semibold text-text">{user?.name}</p>
            <p className="mt-2 break-all text-sm text-text-secondary">{user?.email}</p>
            <p className="mt-1 text-sm text-text-secondary">
              {user?.phone || "No phone number saved"}
            </p>
            <div className="mt-auto pt-5">
              <Link to="/account/profile" className="btn-outline w-full">
                Edit personal details
              </Link>
            </div>
          </AccountSection>
          {/* Delivery addresses */}
          <AccountSection
            className="flex h-full flex-col"
            icon={MapPin}
            title="Delivery addresses"
            description={`${addresses.length} saved ${addresses.length === 1 ? "address" : "addresses"}`}
          >
            {defaultAddress ? (
              <address className="text-sm leading-6 text-text-secondary not-italic">
                <span className="block font-semibold text-text">
                  Default address · {defaultAddress.name}
                </span>
                {formattedDefaultAddress}
              </address>
            ) : (
              <p className="text-sm leading-6 text-text-secondary">
                {addresses.length
                  ? "Choose a default address for quicker checkout."
                  : "Save an address to make your next delivery easier."}
              </p>
            )}
            <div className="mt-auto pt-5">
              <Link
                to="/account/addresses"
                state={addresses.length ? undefined : { addAddress: true }}
                className="btn-outline w-full"
              >
                {addresses.length ? "Manage addresses" : "Add an address"}
              </Link>
            </div>
          </AccountSection>
        </div>
        {/* Saved products */}
        <AccountSection
          icon={Heart}
          title="Your favourites"
          description={`${wishlist.length} saved products`}
          action={
            <Link to="/account/wishlist" className="btn-outline w-full sm:w-auto">
              View wishlist
            </Link>
          }
        >
          {preview.length ? (
            <div className="grid gap-3 sm:grid-cols-3">
              {preview.map((p) => (
                <Link
                  key={p._id}
                  to={`/product/${p.slug}`}
                  className="group min-w-0 rounded-xl border border-border-soft bg-background-soft p-3 transition-colors nr-hover-border nr-focus"
                >
                  <div className="aspect-square overflow-hidden rounded-lg bg-background">
                    {p.images?.[0] ? (
                      <img
                        src={p.images[0]}
                        alt={p.name}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform group-hover:scale-105 motion-reduce:transform-none motion-reduce:transition-none"
                      />
                    ) : (
                      <Heart className="mx-auto mt-8 h-8 w-8 text-primary" aria-hidden="true" />
                    )}
                  </div>
                  <p className="mt-3 line-clamp-2 font-heading text-sm font-bold text-text group-hover:text-primary">
                    {p.name}
                  </p>
                  {p.price != null && (
                    <p className="mt-1 font-semibold text-primary">{formatNaira(p.price)}</p>
                  )}
                </Link>
              ))}
            </div>
          ) : (
            <p className="rounded-xl bg-background-soft p-5 text-sm text-text-secondary">
              {wishlist.length
                ? "Open your wishlist to see all saved products."
                : "Save products you love by tapping the heart icon in the shop."}
            </p>
          )}
        </AccountSection>
        {/* Account security guidance */}
        <div className="flex flex-wrap items-center gap-3 text-sm text-text-secondary">
          <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" /> Manage your account
          security at any time.{" "}
          <Link to="/account/change-password" className="font-semibold text-primary underline">
            Password settings
          </Link>
        </div>
      </div>
    </AccountShell>
  );
};
export default AccountDashboardPage;
