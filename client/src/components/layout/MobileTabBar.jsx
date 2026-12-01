import { Link, useLocation } from "react-router-dom";
import { useAppSelector } from "../../store/store";
import { ShoppingBag, User, Home, Search, Heart } from "lucide-react";

const MobileTabBar = () => {
  // * Current URL location for route matching
  const location = useLocation();

  // * Authenticated user from Redux store
  const { user } = useAppSelector((s) => s.auth);

  // * Cart items from Redux store
  const { items } = useAppSelector((s) => s.cart);

  // * Wishlist items from Redux store
  const { items: wishlist } = useAppSelector((s) => s.wishlist);

  // * Total quantity of items in cart
  const cartCount = items.reduce((sum, i) => sum + i.quantity, 0);

  // * Number of items in wishlist
  const wishlistCount = wishlist.length;

  // * Whether to hide tab bar on admin routes
  const hideTabs = location.pathname.startsWith("/admin");

  // When the user is signed out, the protected tabs don't navigate to
  // /login directly - they carry the page they actually wanted, so the
  // login/register page can resume that flow instead of always dropping
  // them on the account dashboard.
  const tabs = [
    { to: "/", label: "Home", icon: Home },
    { to: "/shop", label: "Shop", icon: Search },
    { to: "/cart", label: "Cart", icon: ShoppingBag, badge: cartCount },
    {
      to: user ? "/account/wishlist" : "/login",
      label: "Wishlist",
      icon: Heart,
      badge: wishlistCount,
      loginTo: "/account/wishlist",
    },
    {
      to: user ? "/account" : "/login",
      label: "Account",
      icon: User,
      loginTo: "/account",
    },
  ];

  if (hideTabs) return null;

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-primary/15 bg-background shadow-[0_-4px_20px_rgba(39,10,10,0.07)] pb-[env(safe-area-inset-bottom)]">
      <div className="grid grid-cols-5 gap-1 px-2 py-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive =
            tab.to !== "/login" &&
            (tab.label === "Account"
              ? location.pathname.startsWith("/account") &&
                location.pathname !== "/account/wishlist"
              : tab.label === "Shop"
                ? location.pathname === "/shop" || location.pathname.startsWith("/product/")
                : location.pathname === tab.to);
          // Signed-out tabs point at /login but carry the page they wanted,
          // so the auth page can resume the original intent.
          const linkState = tab.loginTo ? { from: { pathname: tab.loginTo } } : null;
          return (
            <Link
              key={tab.label}
              to={tab.to}
              state={linkState}
              aria-current={isActive ? "page" : undefined}
              className={`nr-focus relative flex min-w-0 flex-col items-center justify-center gap-1 min-h-12 rounded-button px-1 py-1.5 transition-colors ${isActive ? "bg-accent-soft text-primary" : "text-text-secondary nr-hover-tint nr-hover-text"}`}
            >
              <Icon
                className={`w-5 h-5 transition-colors ${
                  isActive ? "text-primary" : "text-text-secondary"
                }`}
              />
              <span
                className={`text-[11px] font-semibold transition-colors ${
                  isActive ? "text-primary" : "text-text-secondary"
                }`}
              >
                {tab.label}
              </span>
              {tab.badge > 0 && (
                <span className="absolute -top-1 right-1 nr-count">
                  {tab.badge > 99 ? "99+" : tab.badge}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
};

export default MobileTabBar;
