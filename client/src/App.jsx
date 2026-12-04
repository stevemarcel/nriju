import { useEffect, lazy, Suspense } from "react";
import { Routes, Route, useLocation, useNavigate } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "./store/store";
import { fetchMe, clearAuth } from "./slices/authSlice";
import { mergeGuestCart } from "./slices/cartSlice";
import { synchronizeWishlist } from "./slices/wishlistSlice";
import MainLayout from "./components/layout/MainLayout";
import ProtectedRoute from "./components/guards/ProtectedRoute";
import AdminRoute from "./components/guards/AdminRoute";
import PickupRoute from "./components/guards/PickupRoute";
import PickupLayout from "./components/layout/PickupLayout";
import CourierRoute from "./components/guards/CourierRoute";
import AdminLayout from "./components/layout/AdminLayout";
import CourierLayout from "./components/layout/CourierLayout";
import ErrorBoundary from "./components/layout/ErrorBoundary";

// ! Lazy-load route chunks to keep the initial bundle small.
const NewsletterUnsubscribePage = lazy(() => import("./pages/public/NewsletterUnsubscribePage"));
const HomePage = lazy(() => import("./pages/public/HomePage"));
const ShopPage = lazy(() => import("./pages/public/ShopPage"));
const ProductDetailPage = lazy(() => import("./pages/public/ProductDetailPage"));
const CartPage = lazy(() => import("./pages/public/CartPage"));
const LoginPage = lazy(() => import("./pages/public/LoginPage"));
const RegisterPage = lazy(() => import("./pages/public/RegisterPage"));
const ForgotPasswordPage = lazy(() => import("./pages/public/ForgotPasswordPage"));
const ResetPasswordPage = lazy(() => import("./pages/public/ResetPasswordPage"));
const VerifyEmailPage = lazy(() => import("./pages/public/VerifyEmailPage"));
const ConfirmEmailChangePage = lazy(() => import("./pages/public/ConfirmEmailChangePage"));
const EmailChangePage = lazy(() => import("./pages/account/EmailChangePage"));

const AboutPage = lazy(() => import("./pages/public/AboutPage"));
const ContactPage = lazy(() => import("./pages/public/ContactPage"));
const FAQPage = lazy(() => import("./pages/public/FAQPage"));
const AccountRecoveryPage = lazy(() => import("./pages/public/AccountRecoveryPage"));
const AccountRecoveryStatusPage = lazy(() => import("./pages/public/AccountRecoveryStatusPage"));
const AccountRecoveryDisputePage = lazy(() => import("./pages/public/AccountRecoveryDisputePage"));
const StaffAuthenticatorPage = lazy(() => import("./pages/admin/StaffAuthenticatorPage"));
const AdminAccountRecoveryPage = lazy(() => import("./pages/admin/AdminAccountRecoveryPage"));
const AdminAccountRecoveryDetailPage = lazy(
  () => import("./pages/admin/AdminAccountRecoveryDetailPage"),
);
const HelpPage = lazy(() => import("./pages/public/HelpPage"));
const DeliveryPage = lazy(() => import("./pages/public/DeliveryPage"));
const ReturnsPage = lazy(() => import("./pages/public/ReturnsPage"));
const PrivacyPage = lazy(() => import("./pages/public/PrivacyPage"));
const TermsPage = lazy(() => import("./pages/public/TermsPage"));
const CheckoutPage = lazy(() => import("./pages/public/CheckoutPage"));
const CheckoutSuccessPage = lazy(() => import("./pages/public/CheckoutSuccessPage"));

// Account pages
const AccountDashboardPage = lazy(() => import("./pages/account/AccountDashboardPage"));
const AccountOrdersPage = lazy(() => import("./pages/account/AccountOrdersPage"));
const AccountProfilePage = lazy(() => import("./pages/account/AccountProfilePage"));
const AddressesPage = lazy(() => import("./pages/account/AddressesPage"));
const ChangePasswordPage = lazy(() => import("./pages/account/ChangePasswordPage"));
const WishlistPage = lazy(() => import("./pages/account/WishlistPage"));
const NotificationsPage = lazy(() => import("./pages/account/NotificationsPage"));

// Admin pages
const AdminDashboardPage = lazy(() => import("./pages/admin/AdminDashboardPage"));
const AdminProductsPage = lazy(() => import("./pages/admin/AdminProductsPage"));
const AdminPaymentsPage = lazy(() => import("./pages/admin/AdminPaymentsPage"));
const AdminOrdersPage = lazy(() => import("./pages/admin/AdminOrdersPage"));
const AdminUsersPage = lazy(() => import("./pages/admin/AdminUsersPage"));
const AdminUserDetailPage = lazy(() => import("./pages/admin/AdminUserDetailPage"));
const AdminReviewsPage = lazy(() => import("./pages/admin/AdminReviewsPage"));
const AdminCouponsPage = lazy(() => import("./pages/admin/AdminCouponsPage"));
const AdminNewsletterPage = lazy(() => import("./pages/admin/AdminNewsletterPage"));
const AdminActivitiesPage = lazy(() => import("./pages/admin/AdminActivitiesPage"));
const AdminInventoryPage = lazy(() => import("./pages/admin/AdminInventoryPage"));
const AdminSettingsPage = lazy(() => import("./pages/admin/AdminSettingsPage"));
const PickupOperationsPage = lazy(() => import("./pages/pickup/PickupOperationsPage"));
const AdminPickupLocationsPage = lazy(() => import("./pages/admin/AdminPickupLocationsPage"));
const CourierOrdersPage = lazy(() => import("./pages/courier/CourierOrdersPage"));

const App = () => {
  // * Session and cart actions.
  const dispatch = useAppDispatch();

  // * Current route for redirect and scroll handling.
  const location = useLocation();

  // * Programmatic navigation.
  const navigate = useNavigate();

  // * Current account session.
  const { user, loading } = useAppSelector((s) => s.auth);

  // ---

  // * Restore the session from the cookie on mount.
  useEffect(() => {
    dispatch(fetchMe());
  }, [dispatch]);

  // * Merge the guest cart when a verified account is available.
  useEffect(() => {
    if (!loading && user?.isVerified) {
      dispatch(mergeGuestCart());
      dispatch(synchronizeWishlist());
    }
  }, [dispatch, user, loading]);

  // * Handle expired or unauthorized sessions.
  useEffect(() => {
    // ? Clear local authentication and preserve the return location.
    const onUnauthorized = () => {
      dispatch(clearAuth());
      navigate("/login", { state: { from: location }, replace: true });
    };
    window.addEventListener("auth:unauthorized", onUnauthorized);
    return () => window.removeEventListener("auth:unauthorized", onUnauthorized);
  }, [dispatch, navigate, location]);

  // * Reset scroll position on pathname changes.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <ErrorBoundary>
      <Suspense
        fallback={
          <div
            role="status"
            className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background-soft text-sm font-semibold text-primary"
          >
            <span
              aria-hidden="true"
              className="h-9 w-9 animate-spin rounded-full border-4 border-primary/20 border-t-primary motion-reduce:animate-none"
            />{" "}
            Loading page…
          </div>
        }
      >
        <Routes>
          {/* Public storefront */}
          <Route element={<MainLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/shop" element={<ShopPage />} />
            <Route path="/product/:slug" element={<ProductDetailPage />} />
            <Route path="/cart" element={<CartPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/faq" element={<FAQPage />} />
            <Route path="/help" element={<HelpPage />} />
            <Route path="/delivery" element={<DeliveryPage />} />
            <Route path="/returns" element={<ReturnsPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/terms" element={<TermsPage />} />
          </Route>

          {/* Standalone authentication and account recovery pages */}
          <Route path="/newsletter/unsubscribe" element={<NewsletterUnsubscribePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/account-recovery" element={<AccountRecoveryPage />} />
          <Route path="/account-recovery/status" element={<AccountRecoveryStatusPage />} />
          <Route path="/account-recovery/dispute" element={<AccountRecoveryDisputePage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/confirm-email-change" element={<ConfirmEmailChangePage />} />
          <Route
            path="/account/email-change"
            element={
              <ProtectedRoute>
                <EmailChangePage />
              </ProtectedRoute>
            }
          />

          {/* Protected account and checkout pages */}
          <Route
            path="/account"
            element={
              <ProtectedRoute>
                <AccountDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/checkout"
            element={
              <ProtectedRoute>
                <CheckoutPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/checkout/result"
            element={
              <ProtectedRoute>
                <CheckoutSuccessPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/checkout/success"
            element={
              <ProtectedRoute>
                <CheckoutSuccessPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/account/orders"
            element={
              <ProtectedRoute>
                <AccountOrdersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/account/profile"
            element={
              <ProtectedRoute>
                <AccountProfilePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/account/addresses"
            element={
              <ProtectedRoute>
                <AddressesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/account/change-password"
            element={
              <ProtectedRoute>
                <ChangePasswordPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/account/wishlist"
            element={
              <ProtectedRoute>
                <WishlistPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/account/notifications"
            element={
              <ProtectedRoute>
                <NotificationsPage />
              </ProtectedRoute>
            }
          />
          {/* Courier workspace */}
          <Route
            path="/courier"
            element={
              <CourierRoute>
                <CourierLayout />
              </CourierRoute>
            }
          >
            <Route index element={<CourierOrdersPage />} />
          </Route>

          {/* Pickup workspace */}
          <Route
            path="/pickup"
            element={
              <PickupRoute>
                <PickupLayout />
              </PickupRoute>
            }
          >
            <Route index element={<PickupOperationsPage />} />
            <Route path="orders" element={<PickupOperationsPage />} />
            <Route path="history" element={<PickupOperationsPage />} />
          </Route>

          {/* Staff authenticator enrollment */}
          <Route
            path="/admin/staff-authenticator"
            element={
              <AdminRoute allowEnrollment>
                <StaffAuthenticatorPage />
              </AdminRoute>
            }
          />

          {/* Admin workspace */}
          <Route
            path="/admin"
            element={
              <AdminRoute>
                <AdminLayout />
              </AdminRoute>
            }
          >
            <Route index element={<AdminDashboardPage />} />
            <Route path="products" element={<AdminProductsPage />} />
            <Route path="orders" element={<AdminOrdersPage />} />
            <Route path="payments" element={<AdminPaymentsPage />} />
            <Route path="pickup" element={<PickupOperationsPage admin />} />
            <Route path="pickup-locations" element={<AdminPickupLocationsPage />} />
            <Route path="account-recovery" element={<AdminAccountRecoveryPage />} />
            <Route path="account-recovery/:id" element={<AdminAccountRecoveryDetailPage />} />
            <Route path="users/:id" element={<AdminUserDetailPage />} />
            <Route path="users" element={<AdminUsersPage />} />
            <Route path="reviews" element={<AdminReviewsPage />} />
            <Route path="coupons" element={<AdminCouponsPage />} />
            <Route path="newsletter" element={<AdminNewsletterPage />} />
            <Route path="activities" element={<AdminActivitiesPage />} />
            <Route path="inventory" element={<AdminInventoryPage />} />
            <Route path="settings" element={<AdminSettingsPage />} />
          </Route>
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
};

export default App;
