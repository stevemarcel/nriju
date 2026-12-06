import { Link, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { useAppSelector, useAppDispatch } from "../../store/store";
import { toggleCartDrawer } from "../../slices/uiSlice";
import { clearAuth } from "../../slices/authSlice";
import api from "../../services/api";
import {
  ShoppingBag,
  ShoppingCart,
  User,
  Shield,
  Package,
  PackageCheck,
  LogOut,
  Search as SearchIcon,
  Heart,
  HelpCircle,
  BookOpen,
  MessageCircle,
  Truck,
  RotateCcw,
  FileText,
} from "lucide-react";
import NotificationBell from "../notifications/NotificationBell";

const Header = () => {
  // * Redux dispatch for side effects
  const dispatch = useAppDispatch();

  // * Router navigation helper
  const navigate = useNavigate();

  // * Current URL location
  const location = useLocation();

  // * Auth state from Redux store
  const { user, loading } = useAppSelector((s) => s.auth);

  // * Search input value
  const [search, setSearch] = useState("");

  // * Account dropdown open state
  const [accountOpen, setAccountOpen] = useState(false);

  // * Help dropdown open state
  const [helpOpen, setHelpOpen] = useState(false);

  // * Reference for click-outside handler
  const headerRef = useRef(null);

  // * Close both dropdowns on outside clicks or Escape.
  useEffect(() => {
    // ? Dismiss both menus when the pointer clicks outside the header.
    const handleClickOutside = (event) => {
      if (headerRef.current && !headerRef.current.contains(event.target)) {
        setAccountOpen(false);
        setHelpOpen(false);
      }
    };
    // ? Dismiss open menus with Escape.
    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setAccountOpen(false);
        setHelpOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  // * Cart items from Redux store
  const { items } = useAppSelector((s) => s.cart);

  // * Total quantity of items in cart
  const cartCount = items.reduce((sum, i) => sum + i.quantity, 0);

  // * Wishlist items from Redux store
  const { items: wishlistItems } = useAppSelector((s) => s.wishlist);

  // * Number of items in wishlist
  const wishlistCount = wishlistItems.length;

  // * Role-specific portal access.
  const isAdmin = user?.role === "admin" || user?.role === "superAdmin";
  const isCourier = user?.role === "courier";

  // ---

  // ? Handles search form submission by navigating to shop with search params
  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    navigate(`/shop${params.toString() ? `?${params}` : ""}`);
  };

  // ? Navigates to wishlist or redirects to login for guests
  const handleWishlistClick = () => {
    const wishlistPath = "/account/wishlist";

    if (user) {
      navigate(wishlistPath);
      return;
    }

    navigate("/login", { state: { from: { pathname: wishlistPath } } });
  };

  // ? Handles logout by clearing auth and redirecting to login
  const handleLogout = async () => {
    try {
      await api.post("/auth/logout");
    } catch {
      // ! Clear local authentication even if the logout request fails.
    }
    dispatch(clearAuth());
    navigate("/login", { state: { from: location }, replace: true });
  };

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-50 border-b border-primary/15 bg-background shadow-sm"
    >
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex min-h-16 items-center justify-between gap-3 py-2 lg:grid lg:min-h-20 lg:grid-cols-[10rem_minmax(12rem,1fr)_auto]">
          {/* Logo */}
          <div className="flex items-center">
            <Link to="/" className="flex items-center">
              <img
                src="/assets/logos/nriju-logo-full-colour.png"
                alt="Nriju"
                className="h-9 w-24 object-contain lg:h-10 lg:w-32"
              />
            </Link>
          </div>

          {/* Search */}
          <form onSubmit={handleSearchSubmit} className="hidden min-w-0 items-center lg:flex">
            <div className="flex h-11 w-full items-center rounded-full border border-border bg-background-soft p-0.5 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
              <div className="flex items-center px-3 text-text-secondary">
                <SearchIcon className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search products ..."
                aria-label="Search products"
                className="h-full min-w-0 flex-1 bg-transparent text-sm text-text outline-none placeholder:text-text-secondary"
              />
              <button
                type="submit"
                className="btn-primary h-full min-h-0 shrink-0 rounded-full px-5 py-0"
              >
                Search
              </button>
            </div>
          </form>

          {/* Actions */}
          <div className="flex shrink-0 justify-end">
            <div className="flex shrink-0 items-center gap-1.5">
              {/* Account dropdown - hover on desktop, click on touch/keyboard */}
              {loading ? (
                <div className="nr-skeleton h-9 w-9 rounded-full" />
              ) : user ? (
                <div
                  className="group relative"
                  onPointerEnter={(event) => {
                    if (event.pointerType === "mouse") {
                      setAccountOpen(true);
                      setHelpOpen(false);
                    }
                  }}
                  onPointerLeave={(event) => {
                    if (event.pointerType === "mouse") setAccountOpen(false);
                  }}
                >
                  <button
                    type="button"
                    aria-expanded={accountOpen}
                    onClick={(event) => {
                      setAccountOpen(
                        event.nativeEvent.pointerType === "mouse" ? true : !accountOpen,
                      );
                      setHelpOpen(false);
                    }}
                    aria-label="Account menu"
                    className="header-action header-account flex h-10 w-10 shrink-0 gap-1 rounded-full border border-primary/15 p-0 md:h-auto md:min-h-10 md:w-auto md:px-2 md:py-1"
                  >
                    {user?.avatar ? (
                      <img
                        src={user.avatar}
                        alt={user.name}
                        className="h-8 w-8 shrink-0 rounded-full object-cover md:h-6 md:w-6 md:ring-2 md:ring-border"
                      />
                    ) : (
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 font-heading text-sm font-bold text-primary md:h-6 md:w-6 md:ring-2 md:ring-border">
                        {user?.name?.charAt(0).toUpperCase() || "U"}
                      </div>
                    )}
                    <span className="hidden md:block text-sm font-medium mx-2">
                      {user.name?.split(" ")[0]}
                    </span>
                  </button>

                  <div
                    className={`absolute right-0 top-full w-56 bg-background rounded-card shadow-sm border border-border-soft p-2 z-50 transition-opacity duration-150 ${
                      accountOpen ? "opacity-100 visible" : "opacity-0 invisible"
                    }`}
                  >
                    <Link
                      to="/account"
                      className="nr-focus rounded-button px-3 py-2.5 text-sm text-text nr-hover-tint nr-hover-text flex items-center gap-2"
                      onClick={() => setAccountOpen(false)}
                    >
                      <User className="w-4 h-4 text-text-secondary" />
                      Account
                    </Link>
                    <Link
                      to="/account/orders"
                      className="nr-focus rounded-button px-3 py-2.5 text-sm text-text nr-hover-tint nr-hover-text flex items-center gap-2"
                      onClick={() => setAccountOpen(false)}
                    >
                      <Package className="w-4 h-4 text-text-secondary" />
                      Orders
                    </Link>
                    {isAdmin && (
                      <Link
                        to="/admin"
                        className="nr-focus rounded-button px-3 py-2.5 text-sm text-text nr-hover-tint nr-hover-text flex items-center gap-2"
                        onClick={() => setAccountOpen(false)}
                      >
                        <Shield className="w-4 h-4 text-text-secondary" />
                        Admin
                      </Link>
                    )}
                    {user?.role === "pickupStaff" && (
                      <Link
                        to="/pickup"
                        className="nr-focus rounded-button px-3 py-2.5 text-sm text-text nr-hover-tint nr-hover-text flex items-center gap-2"
                        onClick={() => setAccountOpen(false)}
                      >
                        <PackageCheck className="w-4 h-4 text-text-secondary" />
                        Pickup portal
                      </Link>
                    )}
                    {isCourier && (
                      <Link
                        to="/courier"
                        className="nr-focus rounded-button px-3 py-2.5 text-sm text-text nr-hover-tint nr-hover-text flex items-center gap-2"
                        onClick={() => setAccountOpen(false)}
                      >
                        <Truck className="w-4 h-4 text-text-secondary" />
                        Courier portal
                      </Link>
                    )}
                    <button
                      onClick={() => {
                        handleLogout();
                        setAccountOpen(false);
                      }}
                      className="nr-focus w-full rounded-button px-3 py-2.5 text-left text-sm text-destructive nr-hover-danger flex items-center gap-2"
                    >
                      <LogOut className="w-4 h-4" />
                      Logout
                    </button>
                  </div>
                </div>
              ) : (
                <Link
                  to="/login"
                  state={{ from: location }}
                  className="header-action inline-flex rounded-full px-3 py-1.5"
                >
                  Login
                </Link>
              )}

              {user && <NotificationBell />}

              {/* Help dropdown - hover on desktop, click on touch/keyboard */}
              <div
                className="group relative"
                onPointerEnter={(event) => {
                  if (event.pointerType === "mouse") {
                    setHelpOpen(true);
                    setAccountOpen(false);
                  }
                }}
                onPointerLeave={(event) => {
                  if (event.pointerType === "mouse") setHelpOpen(false);
                }}
              >
                <button
                  type="button"
                  aria-expanded={helpOpen}
                  onClick={(event) => {
                    setHelpOpen(event.nativeEvent.pointerType === "mouse" ? true : !helpOpen);
                    setAccountOpen(false);
                  }}
                  className="header-action flex"
                >
                  <HelpCircle className="w-4 h-4" />
                  <div className="hidden sm:block">Help</div>
                </button>
                <div
                  className={`absolute right-0 top-full w-56 bg-background rounded-card shadow-sm border border-border-soft p-2 z-50 transition-opacity duration-150 ${
                    helpOpen ? "opacity-100 visible" : "opacity-0 invisible"
                  }`}
                >
                  <Link
                    to="/help"
                    className="nr-focus rounded-button px-3 py-2.5 text-sm text-text nr-hover-tint nr-hover-text flex items-center gap-2"
                    onClick={() => setHelpOpen(false)}
                  >
                    <BookOpen className="w-4 h-4 text-text-secondary" />
                    Help centre
                  </Link>
                  <Link
                    to="/delivery"
                    className="nr-focus rounded-button px-3 py-2.5 text-sm text-text nr-hover-tint nr-hover-text flex items-center gap-2"
                    onClick={() => setHelpOpen(false)}
                  >
                    <Truck className="w-4 h-4 text-text-secondary" />
                    Delivery Info
                  </Link>
                  <Link
                    to="/returns"
                    className="nr-focus rounded-button px-3 py-2.5 text-sm text-text nr-hover-tint nr-hover-text flex items-center gap-2"
                    onClick={() => setHelpOpen(false)}
                  >
                    <RotateCcw className="w-4 h-4 text-text-secondary" />
                    Returns
                  </Link>
                  <Link
                    to="/faq"
                    className="nr-focus rounded-button px-3 py-2.5 text-sm text-text nr-hover-tint nr-hover-text flex items-center gap-2"
                    onClick={() => setHelpOpen(false)}
                  >
                    <HelpCircle className="w-4 h-4 text-text-secondary" />
                    FAQ
                  </Link>
                  <Link
                    to="/contact"
                    className="nr-focus rounded-button px-3 py-2.5 text-sm text-text nr-hover-tint nr-hover-text flex items-center gap-2"
                    onClick={() => setHelpOpen(false)}
                  >
                    <MessageCircle className="w-4 h-4 text-text-secondary" />
                    Contact
                  </Link>
                  <Link
                    to="/privacy"
                    className="nr-focus rounded-button px-3 py-2.5 text-sm text-text nr-hover-tint nr-hover-text flex items-center gap-2"
                    onClick={() => setHelpOpen(false)}
                  >
                    <Shield className="w-4 h-4 text-text-secondary" />
                    Privacy Policy
                  </Link>
                  <Link
                    to="/terms"
                    className="nr-focus rounded-button px-3 py-2.5 text-sm text-text nr-hover-tint nr-hover-text flex items-center gap-2"
                    onClick={() => setHelpOpen(false)}
                  >
                    <FileText className="w-4 h-4 text-text-secondary" />
                    Terms & Conditions
                  </Link>
                </div>
              </div>

              {/* Shop - large screens only; mobile covers it via the tab bar */}
              <Link to="/shop" className="header-action hidden md:flex">
                <ShoppingBag className="w-4 h-4" />
                Shop
              </Link>

              {/* Cart */}
              <button
                onClick={() => dispatch(toggleCartDrawer())}
                className="header-action hidden md:flex"
                aria-label="Open cart"
              >
                <ShoppingCart className="w-4 h-4" aria-hidden="true" />
                <span>Cart</span>
                {cartCount > 0 && (
                  <span className="nr-count">{cartCount > 99 ? "99+" : cartCount}</span>
                )}
              </button>

              {/* Cart - mobile only */}
              <button
                onClick={() => dispatch(toggleCartDrawer())}
                className="header-action relative inline-flex rounded-full p-2 md:hidden"
                aria-label="Open cart"
              >
                <ShoppingCart className="w-4 h-4" />
                {cartCount > 0 && (
                  <span className="absolute -top-1 -right-1 nr-count ring-2 ring-background">
                    {cartCount > 99 ? "99+" : cartCount}
                  </span>
                )}
              </button>

              {/* Wishlist */}
              <button
                type="button"
                onClick={handleWishlistClick}
                className="header-action hidden md:flex"
                aria-label="Wishlist"
              >
                <Heart className="w-4 h-4" aria-hidden="true" />
                <span>Wishlist</span>
                {wishlistCount > 0 && (
                  <span className="nr-count">{wishlistCount > 99 ? "99+" : wishlistCount}</span>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;
