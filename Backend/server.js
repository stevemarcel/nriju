import User, { ensureSingleSuperAdminIndex } from "./models/User.js";
import Payment from "./models/Payment.js";
import Order, { ensureCheckoutIndexes } from "./models/Order.js";
import OrderCounter from "./models/OrderCounter.js";
import CheckoutAttempt, { ensureCheckoutAttemptIndex } from "./models/CheckoutAttempt.js";
import PaymentReceipt from "./models/PaymentReceipt.js";
import "dotenv/config";

import path from "path";
import express from "express";
import expressSession from "express-session";
// Preserve the string-colour side effects used by operational logs.
import "colors";
import cookieParser from "cookie-parser";
import passport from "passport";

import { trustedClientOrigins, requireTrustedOrigin } from "./utils/trustedOrigins.js";
import { assertPaystackConfiguration } from "./utils/paystackPolicy.js";
import connectDB from "./config/db.js";
import "./config/passport.js";
import { notFound, errorHandler } from "./middleware/error.js";
import { apiLimiter } from "./middleware/rateLimit.js";
import activityLog from "./middleware/activityLog.js";
import { refreshEscalatedPayments } from "./services/paystackService.js";
import { refreshOpenRefunds } from "./services/refundService.js";
import { expirePendingPaymentOrders } from "./services/orderExpiryService.js";
import { startNotificationWorkers } from "./services/notificationWorker.js";
import Notification from "./models/Notification.js";
import EmailOutbox from "./models/EmailOutbox.js";
import ActivityLog from "./models/ActivityLog.js";
import EmailChangeRequest from "./models/EmailChangeRequest.js";
import AccountRecoveryRequest from "./models/AccountRecoveryRequest.js";
import AccountRecoveryAudit from "./models/AccountRecoveryAudit.js";
import AccountRecoveryLimit from "./models/AccountRecoveryLimit.js";
import { startAccountRecoveryWorker } from "./services/accountRecoveryService.js";
import { recoveryEnabled, recoveryConfig } from "./utils/accountRecoveryPolicy.js";

// Routes
import StaffVerification from "./models/StaffVerification.js";
import StaffAuthenticatorAudit from "./models/StaffAuthenticatorAudit.js";
import { keyBytes } from "./utils/staffAuthenticatorCrypto.js";
import staffAuthenticatorRoutes from "./routes/staffAuthenticatorRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import accountRecoveryRoutes from "./routes/accountRecoveryRoutes.js";
import productRoutes from "./routes/productRoutes.js";
import categoryRoutes from "./routes/categoryRoutes.js";
import cartRoutes from "./routes/cartRoutes.js";
import wishlistRoutes from "./routes/wishlistRoutes.js";
import orderRoutes from "./routes/orderRoutes.js";
import paymentRoutes from "./routes/paymentRoutes.js";
import reviewRoutes from "./routes/reviewRoutes.js";
import couponRoutes from "./routes/couponRoutes.js";
import inventoryRoutes from "./routes/inventoryRoutes.js";
import settingRoutes from "./routes/settingRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import newsletterRoutes from "./routes/newsletterRoutes.js";
import checkoutRoutes from "./routes/checkoutRoutes.js";
import pickupLocationRoutes from "./routes/pickupLocationRoutes.js";
import pickupRoutes from "./routes/pickupRoutes.js";
import courierRoutes from "./routes/courierRoutes.js";

const port = process.env.PORT || 5000;
const browserAcceptance =
  process.env.NODE_ENV === "test" && process.env.NRIJU_BROWSER_ACCEPTANCE === "1";
const browserAcceptanceRunId = process.env.NRIJU_BROWSER_ACCEPTANCE_RUN_ID || "";

if (browserAcceptance && !/^[a-zA-Z0-9_-]{8,120}$/.test(browserAcceptanceRunId)) {
  throw new Error("Browser acceptance requires a valid isolated run identifier.");
}

assertPaystackConfiguration();

const app = express();
trustedClientOrigins(); // Fail fast on invalid origin configuration.
if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);

if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  throw new Error(
    "Set SESSION_SECRET to a random secret of at least 32 characters for OAuth state protection.",
  );
}

app.use(
  express.json({
    limit: "10mb",
    verify: (req, res, buffer) => {
      req.rawBody = buffer;
    },
  }),
);
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(activityLog);

// Session support is required by Passport for the OAuth handshake.
app.use(
  expressSession({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 24 * 60 * 60 * 1000,
    },
  }),
);

// Passport for Google OAuth
app.use(passport.initialize());
// Passport session persistence is disabled; express-session holds OAuth state only.

// API rate limiting. Auth endpoints are limited per-route inside
// authRoutes.js (login/register/forgot-password only) - NOT at the
// router level, otherwise GET /auth/me (called on every app mount to
// rehydrate the session) would trip the limit and lock out users.
app.use("/api/v1", apiLimiter);
// The Vite proxy and production storefront use same-origin APIs, not permissive CORS.
app.use("/api/v1", (req, res, next) =>
  ["GET", "HEAD", "OPTIONS"].includes(req.method) ? next() : requireTrustedOrigin(req, res, next),
);

// API Routes
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/staff-authenticator", staffAuthenticatorRoutes);
app.use("/api/v1/recovery", accountRecoveryRoutes);
app.use("/api/v1/products", productRoutes);
app.use("/api/v1/categories", categoryRoutes);
app.use("/api/v1/cart", cartRoutes);
app.use("/api/v1/wishlist", wishlistRoutes);
app.use("/api/v1/orders", orderRoutes);
app.use("/api/v1/payments", paymentRoutes);
app.use("/api/v1/reviews", reviewRoutes);
app.use("/api/v1/coupons", couponRoutes);
app.use("/api/v1/inventory", inventoryRoutes);
app.use("/api/v1/settings", settingRoutes);
app.use("/api/v1/notifications", notificationRoutes);
app.use("/api/v1/admin", adminRoutes);
app.use("/api/v1/newsletter", newsletterRoutes);
app.use("/api/v1/checkout", checkoutRoutes);
app.use("/api/v1/pickup-locations", pickupLocationRoutes);
app.use("/api/v1/courier", courierRoutes);
app.use("/api/v1/pickup", pickupRoutes);

// ! The unguessable run identifier prevents a harness from accepting an unrelated local server.
if (browserAcceptance) {
  app.get("/__qa/readiness", (_req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ success: true, runId: browserAcceptanceRunId });
  });
}

// Serve frontend in production - single-platform deployment
if (process.env.NODE_ENV === "production") {
  const __dirname = path.resolve();
  app.use(express.static(path.join(__dirname, "client/dist")));

  app.get("*", (req, res) => res.sendFile(path.resolve(__dirname, "client", "dist", "index.html")));
} else {
  app.get("/", (req, res) => res.send("Nriju server is ready"));
}

// Error handling
app.use(notFound);
app.use(errorHandler);

const startServer = async () => {
  keyBytes();
  if (recoveryEnabled()) recoveryConfig();
  await connectDB();
  // Explicit index creation also works when automatic index creation is disabled.
  // Never choose or demote a Super Admin automatically if existing data conflicts.
  await ensureSingleSuperAdminIndex();
  const superAdmin = await User.findOne({ role: "superAdmin" }).select("isActive isVerified");
  if (!superAdmin || !superAdmin.isActive || !superAdmin.isVerified)
    console.warn("Super Admin provisioning or recovery requires operator attention.");
  // Create the notification collections and their idempotency indexes before
  // order transactions attempt to write to them for the first time.
  await Promise.all([
    Payment.init(),
    Order.init(),
    OrderCounter.init(),
    CheckoutAttempt.init(),
    PaymentReceipt.init(),
    Notification.init(),
    EmailOutbox.init(),
    ActivityLog.init(),
    EmailChangeRequest.init(),
    AccountRecoveryRequest.init(),
    AccountRecoveryAudit.init(),
    AccountRecoveryLimit.init(),
    StaffVerification.init(),
    StaffAuthenticatorAudit.init(),
  ]);

  await ensureCheckoutIndexes();
  await ensureCheckoutAttemptIndex();

  const onListening = () => {
    console.log(`Nriju server started on port ${port}`.yellow.bold);
    startNotificationWorkers();
    startAccountRecoveryWorker();

    const releaseExpiredOrders = () =>
      expirePendingPaymentOrders().catch((error) =>
        console.error("Could not release expired payment orders:", error.message),
      );
    const checkRefunds = () =>
      refreshOpenRefunds().catch((error) =>
        console.error("Refund check failed:", error.code || error.name),
      );
    const checkEscalatedPayments = () =>
      refreshEscalatedPayments().catch((error) =>
        console.error("Escalated payment check failed:", error.code || error.name),
      );
    setTimeout(checkEscalatedPayments, 20_000).unref();
    setInterval(checkEscalatedPayments, 5 * 60 * 1000).unref();
    setTimeout(checkRefunds, 15_000).unref();
    setInterval(checkRefunds, 5 * 60 * 1000).unref();
    setTimeout(releaseExpiredOrders, 10_000);
    setInterval(releaseExpiredOrders, 5 * 60 * 1000).unref();
  };

  // ! Acceptance binds explicitly to loopback; normal application binding remains unchanged.
  if (browserAcceptance) app.listen(port, "127.0.0.1", onListening);
  else app.listen(port, onListening);
};

startServer().catch((error) => {
  console.error("Could not start Nriju:", error.message);
  process.exit(1);
});
