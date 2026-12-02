import { useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  ChevronLeft,
  ChevronRight,
  Bell,
  ChevronDown,
  Heart,
  LayoutDashboard,
  Lock,
  LogOut,
  MapPin,
  Package,
  ShieldCheck,
  ShoppingBag,
  Store,
  Truck,
  User,
} from "lucide-react";
import Header from "../layout/Header";
import MobileTabBar from "../layout/MobileTabBar";
import CartDrawer from "../ui/CartDrawer";
import { useAppDispatch, useAppSelector } from "../../store/store";
import { clearAuth } from "../../slices/authSlice";
import { useUnreadNotificationCount } from "../../hooks/useNotifications";
import api from "../../services/api";
import { toast } from "sonner";

const ADMIN_ROLES = ["admin", "superAdmin"];

const ACCOUNT_SECTIONS = [
  { label: "Overview", to: "/account", icon: LayoutDashboard },
  { label: "My orders", to: "/account/orders", icon: Package },
  { label: "Wishlist", to: "/account/wishlist", icon: Heart },
  { label: "Notifications", to: "/account/notifications", icon: Bell },
  { label: "Personal details", to: "/account/profile", icon: User },
  { label: "Saved addresses", to: "/account/addresses", icon: MapPin },
  { label: "Password & security", to: "/account/change-password", icon: Lock },
  { label: "Change email", to: "/account/email-change", icon: User },
];

export function AccountPageHeader({
  icon: Icon,
  title,
  description,
  eyebrow = "My account",
  actions,
  children,
}) {
  return (
    <header className="relative mb-6 overflow-hidden rounded-card border border-primary/15 bg-background p-5 shadow-sm sm:p-7">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-20 -top-28 h-72 w-72 rounded-full bg-accent-soft"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-8 -top-16 h-56 w-56 rounded-full border border-primary/15"
      />
      {/* Account page introduction and actions */}
      <div className="relative flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex min-w-0 items-start gap-3 sm:items-center sm:gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-primary sm:h-16 sm:w-16">
            <Icon className="h-6 w-6 sm:h-8 sm:w-8" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-widest text-primary">{eyebrow}</p>
            <h1 className="mt-1 wrap-break-word font-heading text-2xl font-bold leading-tight tracking-tight text-text sm:text-4xl">
              {title}
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-text-secondary">{description}</p>
            {children}
          </div>
        </div>
        {actions && <div className="flex flex-col gap-2 sm:flex-row xl:shrink-0">{actions}</div>}
      </div>
    </header>
  );
}

export function AccountSection({
  icon: Icon,
  title,
  description,
  action,
  children,
  className = "",
}) {
  return (
    <section className={`account-card ${className}`}>
      {/* Section heading and action */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-primary">
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-heading text-lg font-bold text-text">{title}</h2>
            {description && (
              <p className="mt-1 text-xs leading-5 text-text-secondary">{description}</p>
            )}
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

const AccountShell = ({ children }) => {
  // * Current route, navigation, and account summary.
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const user = useAppSelector((s) => s.auth.user);
  const savedCount = useAppSelector((s) => s.wishlist.items.length);
  // * Unread notification count and query status.
  const {
    data: unread = 0,
    isPending: unreadPending,
    isError: unreadError,
  } = useUnreadNotificationCount(Boolean(user));
  // * Mobile navigation and sign-out progress.
  const [expanded, setExpanded] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  // * Active account section and staff portal shortcut.
  const current = ACCOUNT_SECTIONS.find((item) => item.to === pathname) || ACCOUNT_SECTIONS[0];
  const rolePortal = ADMIN_ROLES.includes(user?.role)
    ? { to: "/admin", label: "Admin dashboard", icon: ShieldCheck }
    : user?.role === "courier"
      ? { to: "/courier", label: "Courier portal", icon: Truck }
      : user?.role === "pickupStaff"
        ? { to: "/pickup", label: "Pickup portal", icon: Store }
        : null;
  // ---

  // ? Revoke the session and return to sign-in.
  const handleLogout = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await api.post("/auth/logout");
      dispatch(clearAuth());
      navigate("/login", { replace: true });
    } catch {
      toast.error("Unable to sign out. Please try again.");
      setSigningOut(false);
    }
  };
  // ? Render an account navigation link and its count.
  const renderLink = ({ to, label, icon: Icon }) => {
    const count =
      to === "/account/wishlist" ? savedCount : to === "/account/notifications" ? unread : 0;
    return (
      <NavLink
        key={to}
        to={to}
        end
        onClick={() => setExpanded(false)}
        className={({ isActive }) =>
          `flex min-h-11 items-center gap-3 rounded-button px-3 py-2.5 text-sm font-semibold transition-colors nr-focus ${isActive ? "bg-primary text-on-accent" : "text-text-secondary nr-hover-tint nr-hover-text"}`
        }
      >
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">{label}</span>
        {to === "/account/notifications" && unreadPending ? (
          <span
            className="nr-skeleton h-5 w-5 shrink-0"
            role="status"
            aria-label="Loading unread count"
          />
        ) : (
          count > 0 &&
          !(to === "/account/notifications" && unreadError) && (
            <span className={`nr-count shrink-0 ${pathname === to ? "nr-count-on-primary" : ""}`}>
              {count > 99 ? "99+" : count}
            </span>
          )
        )}
        <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />
      </NavLink>
    );
  };
  return (
    <div className="min-h-screen bg-background-soft">
      {/* Site header */}
      <Header />
      <div className="mx-auto w-full max-w-7xl px-3 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-5 sm:px-6 sm:pt-7 md:pb-12 lg:px-8">
        {/* Account shortcuts */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <Link
            to={pathname === "/account" ? "/shop" : "/account"}
            className="btn-outline min-h-10 px-3 text-xs sm:text-sm"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            {pathname === "/account" ? "Back to shop" : "Back to account"}
          </Link>
          <Link to="/help" className="btn-outline min-h-10 px-3 text-xs sm:text-sm">
            Need help? <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
        <div className="grid items-start gap-5 lg:grid-cols-[15.5rem_minmax(0,1fr)] xl:grid-cols-[17rem_minmax(0,1fr)] xl:gap-7">
          {/* Account sidebar */}
          <aside className="min-w-0 rounded-card border border-border-soft bg-background shadow-sm lg:sticky lg:top-28 lg:max-h-[calc(100dvh-8rem)] lg:overflow-y-auto">
            {/* Signed-in customer */}
            <div className="flex items-center gap-3 rounded-t-card border-b border-border-soft bg-background p-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent-soft font-heading text-lg font-bold text-primary ring-2 ring-primary/10">
                {user?.avatar ? (
                  <img src={user.avatar} alt="" className="h-full w-full object-cover" />
                ) : (
                  user?.name?.charAt(0)?.toUpperCase() || "U"
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-heading text-sm font-bold text-text">
                  {user?.name || "My account"}
                </p>
                <p className="truncate text-xs text-text-secondary">{user?.email}</p>
              </div>
            </div>
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls="account-navigation"
              onClick={() => setExpanded((value) => !value)}
              className="flex min-h-12 w-full items-center justify-between gap-3 rounded-button px-4 py-3 text-left text-sm font-semibold text-primary lg:hidden nr-focus"
            >
              <span className="flex items-center gap-2">
                <current.icon className="h-4 w-4" aria-hidden="true" />
                <span className="text-text-secondary">Account menu ·</span> {current.label}
              </span>
              <ChevronDown
                className={`h-4 w-4 transition-transform motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </button>
            {/* Account navigation */}
            <nav
              id="account-navigation"
              aria-label="Account navigation"
              className={`${expanded ? "block" : "hidden"} p-3 lg:block`}
            >
              <p className="px-3 pb-2 pt-1 text-xs font-bold uppercase tracking-wider text-text-secondary">
                Shopping
              </p>
              <div className="space-y-1">{ACCOUNT_SECTIONS.slice(0, 4).map(renderLink)}</div>
              <p className="mt-4 border-t border-border-soft px-3 pb-2 pt-4 text-xs font-bold uppercase tracking-wider text-text-secondary">
                Settings
              </p>
              <div className="space-y-1">{ACCOUNT_SECTIONS.slice(4).map(renderLink)}</div>
              <div className="mt-4 space-y-1 border-t border-border-soft pt-3">
                {rolePortal && renderLink(rolePortal)}
                <Link
                  to="/shop"
                  className="flex min-h-11 items-center gap-3 rounded-button px-3 text-sm font-semibold text-text-secondary nr-hover-tint nr-hover-text nr-focus"
                >
                  <ShoppingBag className="h-4 w-4" aria-hidden="true" /> Continue shopping
                </Link>
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={handleLogout}
                  className="flex min-h-11 w-full items-center gap-3 rounded-button px-3 text-left text-sm font-semibold text-destructive nr-hover-danger disabled:opacity-50 nr-focus"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  {signingOut ? "Signing out…" : "Sign out"}
                </button>
              </div>
            </nav>
          </aside>
          {/* Page content */}
          <main id="account-content" className="min-w-0">
            {children}
          </main>
        </div>
        {/* Account footer */}
        <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border-soft pt-5 text-xs text-text-secondary">
          <span>Nriju · Your account</span>
          <div className="flex flex-wrap gap-4">
            <Link className="nr-hover-text hover:underline" to="/help">
              Help centre
            </Link>
            <Link className="nr-hover-text hover:underline" to="/privacy">
              Privacy
            </Link>
            <Link className="nr-hover-text hover:underline" to="/returns">
              Returns
            </Link>
          </div>
        </footer>
      </div>
      {/* Mobile navigation */}
      <MobileTabBar />
      {/* Cart overlay */}
      <CartDrawer />
    </div>
  );
};
export default AccountShell;
