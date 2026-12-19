// Opt-in integration test. Use a disposable replica set, never a production database.
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

const uri = process.env.ADMIN_SECURITY_TEST_MONGO_URI;

test(
  "administrator invariants and public cost isolation through real routes",
  { skip: !uri },
  async (t) => {
    process.env.JWT_SECRET = randomBytes(32).toString("hex");
    process.env.SESSION_SECRET = randomBytes(32).toString("hex");
    process.env.SALT = "4";
    process.env.CLIENT_URL = "http://localhost:5173";
    // No gateway calls are needed for these fixture orders.
    delete process.env.PAYSTACK_SECRET_KEY;
    delete process.env.BREVO_API_KEY;
    const { default: mongoose } = await import("mongoose");
    const { default: express } = await import("express");
    const { createOAuthSession } = await import("../config/oauthSession.js");
    const { default: User, ensureSingleSuperAdminIndex } = await import("../models/User.js");
    const { default: Product } = await import("../models/Product.js");
    const { default: Category } = await import("../models/Category.js");
    const { default: Inventory } = await import("../models/Inventory.js");
    const { default: Order } = await import("../models/Order.js");
    const { logout, resetPassword } = await import("../controllers/authController.js");
    const { auth } = await import("../middleware/auth.js");
    const { default: PasswordResetToken } = await import("../models/PasswordResetToken.js");
    const { issueSecret } = await import("../utils/authSecurity.js");
    const { default: Payment } = await import("../models/Payment.js");
    const { default: adminRoutes } = await import("../routes/adminRoutes.js");
    const { default: productRoutes } = await import("../routes/productRoutes.js");
    const { default: cartRoutes } = await import("../routes/cartRoutes.js");
    const { default: wishlistRoutes } = await import("../routes/wishlistRoutes.js");
    const { default: paymentRoutes } = await import("../routes/paymentRoutes.js");
    const { default: orderRoutes } = await import("../routes/orderRoutes.js");
    const { default: reviewRoutes } = await import("../routes/reviewRoutes.js");
    const { default: newsletterRoutes } = await import("../routes/newsletterRoutes.js");
    const { default: settingRoutes } = await import("../routes/settingRoutes.js");
    const { default: notificationRoutes } = await import("../routes/notificationRoutes.js");
    const { default: checkoutRoutes } = await import("../routes/checkoutRoutes.js");
    const { default: Review } = await import("../models/Review.js");
    const { default: Subscriber } = await import("../models/Subscriber.js");
    const { default: Setting } = await import("../models/Setting.js");
    const { default: Notification } = await import("../models/Notification.js");
    const { processDueReviewReminders } = await import("../services/reviewReminderService.js");
    const { createUserNotification } = await import("../services/notificationService.js");
    const { errorHandler } = await import("../middleware/error.js");
    const { generateToken } = await import("../utils/token.js");
    const { withAuthorizedUserMutation } = await import("../services/adminUserMutation.js");
    const dbName = `nriju_admin_security_test_${randomBytes(8).toString("hex")}`;
    let server;
    await mongoose.connect(uri, { dbName });
    try {
      await ensureSingleSuperAdminIndex();
      await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
      const makeUser = (email, role, extra = {}) =>
        User.create({
          email,
          name: email,
          password: "fixture-password-long",
          role,
          isVerified: true,
          staffAuthenticatorReady: ["admin", "superAdmin"].includes(role),
          ...extra,
        });
      const app = express();
      app.use(express.json());
      // Two independently initialized stores must recover the same OAuth session.
      app.use("/test/oauth-a", await createOAuthSession());
      app.use("/test/oauth-b", await createOAuthSession());
      app.get("/test/oauth-a/start", (req, res) => {
        req.session.oauthProbe = "fixture-state";
        res.json({ success: true });
      });
      app.get("/test/oauth-b/read", (req, res) => {
        res.json({ state: req.session.oauthProbe ?? null });
      });
      app.post("/test/logout", logout);
      app.post("/test/reset", resetPassword);
      app.get("/test/session", auth, (_req, res) => res.json({ success: true }));
      app.use("/admin", adminRoutes);
      app.use("/products", productRoutes);
      app.use("/cart", cartRoutes);
      app.use("/wishlist", wishlistRoutes);
      app.use("/payments", paymentRoutes);
      app.use("/orders", orderRoutes);
      app.use("/reviews", reviewRoutes);
      app.use("/newsletter", newsletterRoutes);
      app.use("/settings", settingRoutes);
      app.use("/notifications", notificationRoutes);
      app.use("/checkout", checkoutRoutes);
      app.use(errorHandler);
      server = await new Promise((resolve) => {
        const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
      });
      const base = `http://127.0.0.1:${server.address().port}`;
      const request = async (method, path, actor, body) => {
        const response = await fetch(`${base}${path}`, {
          method,
          headers: {
            "Content-Type": "application/json",
            ...(actor
              ? { Authorization: `Bearer ${generateToken(actor._id, actor.sessionVersion)}` }
              : {}),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        return { status: response.status, body: await response.json() };
      };
      await t.test("OAuth sessions persist across store instances and expire safely", async () => {
        const collection = mongoose.connection.db.collection("oauth_sessions");
        const indexes = await collection.indexes();
        assert.ok(
          indexes.some((index) => index.key.expires === 1 && index.expireAfterSeconds === 0),
        );

        const started = await fetch(`${base}/test/oauth-a/start`);
        assert.equal(started.status, 200);
        const setCookie = started.headers.get("set-cookie");
        assert.ok(setCookie);
        assert.match(setCookie, /HttpOnly/i);
        assert.match(setCookie, /SameSite=Lax/i);
        const cookie = setCookie.split(";")[0];

        const read = () => fetch(`${base}/test/oauth-b/read`, { headers: { cookie } });
        const restored = await read();
        assert.equal(restored.status, 200);
        assert.equal((await restored.json()).state, "fixture-state");

        const stored = await collection.findOne({});
        assert.ok(stored);
        assert.ok(stored.expires.getTime() > Date.now());
        await collection.updateOne({ _id: stored._id }, { $set: { expires: new Date(0) } });
        const expired = await read();
        assert.equal(expired.status, 200);
        assert.equal((await expired.json()).state, null);
      });
      const admin = await makeUser("admin@example.test", "admin");
      const customer = await makeUser("customer@example.test", "customer");
      let superAdmin;
      await t.test("the partial unique index rejects concurrent Super Admin creation", async () => {
        const attempts = await Promise.allSettled([
          makeUser("owner-one@example.test", "superAdmin"),
          makeUser("owner-two@example.test", "superAdmin", { isActive: false }),
        ]);
        assert.equal(attempts.filter((attempt) => attempt.status === "fulfilled").length, 1);
        assert.equal(attempts.find((attempt) => attempt.status === "rejected").reason.code, 11000);
        superAdmin = attempts.find((attempt) => attempt.status === "fulfilled").value;
        // Bring the isolated fixture into an active state for route tests.
        await User.updateOne({ _id: superAdmin._id }, { $set: { isActive: true } });
        superAdmin = await User.findById(superAdmin._id);
        assert.equal(await User.countDocuments({ role: "superAdmin" }), 1);
      });
      await t.test(
        "admin authentication indicators and filters protect provider identifiers",
        async () => {
          const linked = await makeUser("google-only@example.test", "customer", {
            googleId: "fixture-google-only",
            passwordConfigured: false,
          });
          const both = await makeUser("google-both@example.test", "customer", {
            googleId: "fixture-google-both",
            passwordConfigured: true,
          });
          const legacy = await makeUser("google-legacy@example.test", "customer", {
            googleId: "fixture-google-legacy",
          });
          const noPassword = await makeUser("no-password@example.test", "customer", {
            passwordConfigured: false,
          });
          const accounts = [
            [linked, true, false],
            [both, true, true],
            [legacy, true, null],
            [customer, false, true],
            [noPassword, false, false],
          ];
          const assertProjection = (user, googleLinked, hasPassword) => {
            assert.equal(user.googleLinked, googleLinked);
            assert.equal(user.hasPassword, hasPassword);
            for (const key of ["googleId", "password", "passwordConfigured"]) {
              assert.equal(Object.hasOwn(user, key), false, `Leaked ${key}`);
            }
          };
          const list = await request("GET", "/admin/users?limit=100", admin);
          assert.equal(list.status, 200);
          for (const [account, googleLinked, hasPassword] of accounts) {
            const row = list.body.data.find((user) => user._id === String(account._id));
            assertProjection(row, googleLinked, hasPassword);
            const detail = await request("GET", `/admin/users/${account._id}`, admin);
            assert.equal(detail.status, 200);
            assertProjection(detail.body.data, googleLinked, hasPassword);
          }
          const google = await request("GET", "/admin/users?authentication=google&limit=1", admin);
          assert.equal(google.status, 200);
          assert.equal(google.body.meta.total, 3);
          assert.equal(google.body.data.length, 1);
          const matching = await request(
            "GET",
            "/admin/users?authentication=both&roles=customer&search=google-both",
            admin,
          );
          assert.equal(matching.status, 200);
          assert.equal(matching.body.meta.total, 1);
          assert.equal(matching.body.data[0]._id, String(both._id));
          const passwords = await request(
            "GET",
            "/admin/users?authentication=password&roles=customer",
            admin,
          );
          assert.equal(passwords.status, 200);
          assert.deepEqual(
            passwords.body.data.map((user) => user._id),
            [String(customer._id)],
          );
          assert.equal(
            (await request("GET", "/admin/users?authentication=invalid", admin)).status,
            400,
          );
          assert.equal((await request("GET", "/admin/users", customer)).status, 403);
          const updated = await request("PATCH", `/admin/users/${linked._id}`, admin, {
            phone: "08000000000",
          });
          assert.equal(updated.status, 200);
          assertProjection(updated.body.data, true, false);
          await User.deleteMany({
            _id: { $in: [linked._id, both._id, legacy._id, noPassword._id] },
          });
        },
      );
      const update = (actor, target, patch) =>
        request("PATCH", `/admin/users/${target._id}`, actor, patch);
      await t.test(
        "API rejects privilege escalation, peer edits and Super Admin lockout",
        async () => {
          assert.equal((await update(admin, customer, { role: "admin" })).status, 403);
          assert.equal((await update(admin, superAdmin, { name: "Blocked" })).status, 403);
          assert.equal((await update(admin, admin, { isActive: false })).status, 403);
          assert.equal((await update(superAdmin, customer, { role: "superAdmin" })).status, 403);
          for (const patch of [{ role: "admin" }, { isActive: false }, { isVerified: false }]) {
            assert.equal((await update(superAdmin, superAdmin, patch)).status, 409);
          }
          assert.equal(
            (await request("DELETE", `/admin/users/${superAdmin._id}/avatar`, admin)).status,
            403,
          );
          assert.equal((await update(superAdmin, superAdmin, { name: "Owner" })).status, 200);
          assert.equal((await update(admin, customer, { phone: "08000000000" })).status, 200);
          const owner = await User.findById(superAdmin._id);
          assert.equal(owner.role, "superAdmin");
          assert.equal(owner.isActive, true);
          assert.equal(owner.isVerified, true);
        },
      );
      await t.test(
        "Admin promotion resets enrolment, and stale actor authority fails closed",
        async () => {
          const promoted = await update(superAdmin, customer, { role: "admin" });
          assert.equal(promoted.status, 200);
          assert.equal(promoted.body.data.staffAuthenticatorReady, false);
          assert.equal((await update(superAdmin, customer, { role: "customer" })).status, 200);
          const staleActor = await User.findById(admin._id);
          assert.equal((await update(superAdmin, admin, { role: "customer" })).status, 200);
          await assert.rejects(
            withAuthorizedUserMutation(staleActor, customer._id, () =>
              assert.fail("stale actor wrote"),
            ),
            { status: 403 },
          );
          assert.equal((await update(staleActor, customer, { name: "Blocked" })).status, 401);
        },
      );
      await t.test(
        "storefront, cart, wishlist and payment responses omit internal costs",
        async () => {
          const buyer = await User.findById(customer._id);
          const category = await Category.create({ name: "Fixture category" });
          const product = await Product.create({
            name: "Fixture food",
            description: "Fixture only",
            price: 5000,
            costPrice: 2000,
            category: category._id,
            stock: 10,
            isFeatured: true,
          });
          const batch = await Inventory.create({
            product: product._id,
            batch: "FIXTURE",
            quantity: 10,
            unitCost: 2000,
            supplier: "Private supplier",
          });
          const assertPublic = (value) => {
            const json = JSON.stringify(value);
            for (const key of [
              "costPrice",
              "unitCost",
              "costOfGoodsSold",
              "stockAllocations",
              "supplier",
            ]) {
              assert.equal(json.includes(`"${key}"`), false, `Leaked ${key}`);
            }
          };
          for (const route of ["/products", "/products/featured", `/products/${product.slug}`]) {
            const response = await request("GET", route);
            assert.equal(response.status, 200);
            assertPublic(response.body);
          }
          const adminProducts = await request("GET", "/products/all", superAdmin);
          assert.equal(adminProducts.status, 200);
          assert.equal(adminProducts.body.data[0].costPrice, 2000);
          assert.equal((await request("GET", "/products/all", buyer)).status, 403);
          const added = await request("POST", "/cart/items", buyer, {
            productId: String(product._id),
          });
          assert.equal(added.status, 200);
          assertPublic(added.body);
          assert.equal(added.body.data[0].product.price, 5000);
          for (const response of [
            await request("GET", "/cart", buyer),
            await request("PUT", `/cart/items/${product._id}`, buyer, { quantity: 2 }),
          ]) {
            assert.equal(response.status, 200);
            assertPublic(response.body);
          }
          assert.equal(
            (await request("POST", "/wishlist/items", buyer, { productId: String(product._id) }))
              .status,
            200,
          );
          const wishlist = await request("GET", "/wishlist", buyer);
          assert.equal(wishlist.status, 200);
          assertPublic(wishlist.body);
          assert.equal(wishlist.body.data[0].price, 5000);
          const removed = await request("DELETE", `/cart/items/${product._id}`, buyer);
          assert.equal(removed.status, 200);
          assertPublic(removed.body);
          const order = await Order.create({
            orderNumber: "NRJ-SECURITY-FIXTURE",
            user: buyer._id,
            shippingAddress: {
              name: "Buyer",
              phone: "08000000000",
              line1: "Fixture",
              city: "Lagos",
              state: "Lagos",
            },
            deliveryMethod: "own",
            paymentMethod: "paystack",
            paymentStatus: "paid",
            status: "confirmed",
            subtotal: 5000,
            total: 5000,
            items: [
              {
                product: product._id,
                name: product.name,
                price: 5000,
                quantity: 1,
                costOfGoodsSold: 2000,
                stockAllocations: [{ batch: batch._id, quantity: 1, unitCost: 2000 }],
              },
            ],
          });
          for (const response of [
            await request("POST", "/payments/initialize", buyer, { orderId: String(order._id) }),
            await request("POST", `/payments/orders/${order._id}/check`, buyer),
            await request("GET", `/orders/${order._id}`, buyer),
          ]) {
            assert.equal(response.status, 200);
            assertPublic(response.body);
          }
          const adminOrder = await request("GET", `/orders/${order._id}`, superAdmin);
          assert.equal(adminOrder.status, 200);
          assert.equal(adminOrder.body.data.items[0].costOfGoodsSold, 2000);
          assert.equal(adminOrder.body.data.items[0].stockAllocations[0].unitCost, 2000);
        },
      );
      await t.test(
        "cart rejects invalid quantities, merges idempotently and hides archived products",
        async () => {
          const buyer = await User.findById(customer._id);
          const category = await Category.create({ name: "Cart regression category" });
          const product = await Product.create({
            name: "Cart regression food",
            description: "Fixture",
            price: 5000,
            category: category._id,
          });
          await Inventory.create({ product: product._id, batch: "CART-FIXTURE", quantity: 10 });
          const productId = String(product._id);
          for (const quantity of [0, -1, 1.5, "2"]) {
            assert.equal(
              (await request("POST", "/cart/items", buyer, { productId, quantity })).status,
              400,
            );
          }
          const merge = { items: [{ productId, quantity: 3 }] };
          const responses = await Promise.all([
            request("POST", "/cart/merge", buyer, merge),
            request("POST", "/cart/merge", buyer, merge),
          ]);
          assert.ok(responses.every((r) => r.status === 200));
          const cart = await request("GET", "/cart", buyer);
          assert.equal(
            cart.body.data.find((item) => String(item.product._id) === productId).quantity,
            3,
          );
          await request("POST", "/wishlist/items", buyer, { productId });
          await Inventory.updateMany({ product: product._id }, { $set: { quantity: 0 } });
          assert.equal(
            (await request("PUT", `/cart/items/${productId}`, buyer, { quantity: 1 })).status,
            409,
          );
          await Category.updateOne({ _id: category._id }, { $set: { isActive: false } });
          assert.equal((await request("GET", `/products/${product.slug}`)).status, 404);
          assert.ok(
            !(await request("GET", "/cart", buyer)).body.data.some(
              (item) => String(item.product._id) === productId,
            ),
          );
          assert.ok(
            !(await request("GET", "/wishlist", buyer)).body.data.some(
              (item) => String(item._id) === productId,
            ),
          );
        },
      );
      await t.test(
        "dashboard distinguishes verified collections from unpaid or unsupported orders",
        async () => {
          const stats = await request("GET", "/admin/stats", superAdmin);
          assert.equal(stats.status, 200);
          assert.equal(stats.body.data.revenue, 0);
          assert.ok(stats.body.data.financial.bookedOrderValue > 0);
          const order = await Order.findOne({ orderNumber: "NRJ-SECURITY-FIXTURE" });
          await Order.updateOne({ _id: order._id }, { $set: { paymentRef: "finance-fixture" } });
          await Payment.create({
            order: order._id,
            provider: "paystack",
            paystackRef: "finance-fixture",
            amount: order.total,
            status: "success",
            paidAt: new Date(),
            gatewayDomain: "test",
            chargedAmount: order.total,
            customerFee: 0,
            gatewayFee: 100,
          });
          const verified = await request("GET", "/admin/stats", superAdmin);
          assert.equal(verified.status, 200);
          assert.equal(verified.body.data.revenue, order.total);
          assert.equal(verified.body.data.financial.collections[0]._id.domain, "test");
        },
      );
      await t.test("courier with outstanding assignments cannot lose access", async () => {
        const courier = await makeUser("continuity-courier@example.test", "courier");
        const order = await Order.findOne({ orderNumber: "NRJ-SECURITY-FIXTURE" });
        await Order.updateOne({ _id: order._id }, { $set: { assignedCourier: courier._id } });
        assert.equal((await update(superAdmin, courier, { isActive: false })).status, 409);
        await Order.updateOne({ _id: order._id }, { $unset: { assignedCourier: 1 } });
        assert.equal((await update(superAdmin, courier, { isActive: false })).status, 200);
      });
      await t.test("logout revokes only the presented session", async () => {
        const buyer = await User.findById(customer._id);
        const first = generateToken(buyer._id, buyer.sessionVersion);
        const second = generateToken(buyer._id, buyer.sessionVersion);
        const call = (url, token, method = "GET") =>
          fetch(`${base}${url}`, { method, headers: { Authorization: `Bearer ${token}` } });
        assert.equal((await call("/test/logout", first, "POST")).status, 200);
        assert.equal((await call("/test/session", first)).status, 401);
        assert.equal((await call("/test/session", second)).status, 200);
      });
      await t.test(
        "password reset atomically consumes a link and revokes old sessions",
        async () => {
          const buyer = await User.findById(customer._id);
          const secret = issueSecret();
          await PasswordResetToken.create({
            user: buyer._id,
            email: buyer.email,
            sessionVersion: buyer.sessionVersion,
            token: secret.hash,
            expiresAt: new Date(Date.now() + 60000),
          });
          const body = { token: secret.raw, newPassword: "new-fixture-password-123" };
          const results = await Promise.all([
            request("POST", "/test/reset", null, body),
            request("POST", "/test/reset", null, body),
          ]);
          assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
          const changed = await User.findById(buyer._id).select("+password");
          assert.equal(changed.sessionVersion, buyer.sessionVersion + 1);
          assert.ok(await changed.matchPassword(body.newPassword));
          assert.equal(await PasswordResetToken.countDocuments({ user: buyer._id }), 0);
        },
      );
      await t.test(
        "rejected reviews can be revised; stale moderation cannot approve the revision",
        async () => {
          const buyer = await User.findById(customer._id);
          const order = await Order.findOne({ orderNumber: "NRJ-SECURITY-FIXTURE" });
          await Order.updateOne(
            { _id: order._id },
            { $set: { status: "delivered", completedAt: new Date() } },
          );
          const product = order.items[0].product;
          const submitted = await request("POST", "/reviews", buyer, {
            productId: product,
            rating: 2,
            comment: "First version",
          });
          assert.equal(submitted.status, 201);
          const id = submitted.body.data._id;
          const first = await request("PATCH", `/reviews/${id}/moderate`, superAdmin, {
            status: "rejected",
            moderationNote: "Revise",
            version: 0,
          });
          assert.equal(first.status, 200);
          const eligible = await request("GET", `/reviews/order/${order._id}/eligible`, buyer);
          assert.equal(eligible.body.data.items[0].reviewed, false);
          const revised = await request("PATCH", `/reviews/${id}`, buyer, {
            rating: 5,
            comment: "Revised",
          });
          assert.equal(revised.status, 200);
          assert.equal(revised.body.data.status, "pending");
          assert.equal(
            (
              await request("PATCH", `/reviews/${id}/moderate`, superAdmin, {
                status: "approved",
                version: 0,
              })
            ).status,
            409,
          );
          assert.equal(
            (
              await request("PATCH", `/reviews/${id}/moderate`, superAdmin, {
                status: "approved",
                version: revised.body.data.__v,
              })
            ).status,
            200,
          );
          const updated = await Product.findById(product);
          assert.equal(updated.reviewCount, 1);
          assert.equal(updated.averageRating, 5);
          assert.equal(await Review.countDocuments({ user: buyer._id, product }), 1);
        },
      );
      await t.test(
        "newsletter signup is concurrent-safe and unsubscribe requires its secret",
        async () => {
          const email = "newsletter-fixture@example.test";
          const results = await Promise.all([
            request("POST", "/newsletter", null, { email }),
            request("POST", "/newsletter", null, { email: email.toUpperCase() }),
          ]);
          assert.deepEqual(results.map((r) => r.status).sort(), [200, 201]);
          assert.equal(await Subscriber.countDocuments({ email }), 1);
          const secret = issueSecret();
          await Subscriber.updateOne({ email }, { $set: { unsubscribeTokenHash: secret.hash } });
          await request("POST", "/newsletter/unsubscribe", null, { token: issueSecret().raw });
          assert.equal(await Subscriber.countDocuments({ email }), 1);
          assert.equal(
            (await request("POST", "/newsletter/unsubscribe", null, { token: secret.raw })).status,
            200,
          );
          assert.equal(
            (await request("POST", "/newsletter/unsubscribe", null, { token: secret.raw })).status,
            200,
          );
          assert.equal(await Subscriber.countDocuments({ email }), 0);
        },
      );
      await t.test("bulk settings validate all values before committing any update", async () => {
        await Setting.create({ key: "delivery_fee_own", value: 5000 });
        const invalid = await request("PUT", "/settings", superAdmin, {
          delivery_fee_own: 9000,
          vat_rate_basis_points: 10001,
        });
        assert.equal(invalid.status, 400);
        assert.equal((await Setting.findOne({ key: "delivery_fee_own" })).value, 5000);
        assert.equal(
          (
            await request("PUT", "/settings", superAdmin, {
              delivery_fee_own: 9000,
              vat_rate_basis_points: 750,
            })
          ).status,
          200,
        );
        assert.equal((await Setting.findOne({ key: "delivery_fee_own" })).value, 9000);
      });
      await t.test(
        "delivery zones reject unsupported states in quotes and order creation",
        async () => {
          const buyer = await User.findById(customer._id);
          const product = await Product.findOne({ name: "Fixture food" });
          await request("PUT", "/settings", superAdmin, { delivery_states_own: "Lagos" });
          const body = {
            items: [{ productId: String(product._id), quantity: 1 }],
            deliveryMethod: "own",
            shippingAddress: { state: "Abuja" },
          };
          assert.equal((await request("POST", "/checkout/quote", buyer, body)).status, 409);
          assert.equal(
            (
              await request("POST", "/checkout/quote", buyer, {
                ...body,
                shippingAddress: { state: "Lagos State" },
              })
            ).status,
            200,
          );
          const { calculateCheckoutPricing } =
            await import("../services/checkoutPricingService.js");
          const session = await mongoose.startSession();
          try {
            await assert.rejects(
              session.withTransaction(() =>
                calculateCheckoutPricing({ ...body, shippingAddress: { state: "Abuja" }, session }),
              ),
              { status: 409 },
            );
          } finally {
            await session.endSession();
          }
        },
      );
      await t.test(
        "optional notification preferences preserve security and reminders stop after three sends or dismissal",
        async () => {
          const buyer = await User.findById(customer._id);
          assert.equal(
            (
              await request("PATCH", "/notifications/preferences", buyer, {
                promotionalNotificationsEnabled: false,
              })
            ).status,
            200,
          );
          assert.equal(
            await createUserNotification({
              user: buyer._id,
              type: "promo",
              title: "Promo",
              message: "Fixture",
            }),
            null,
          );
          assert.ok(
            await createUserNotification({
              user: buyer._id,
              type: "security",
              title: "Security",
              message: "Fixture",
            }),
          );
          assert.equal(
            (await request("PATCH", "/notifications/preferences", buyer, { security: false }))
              .status,
            400,
          );
          const order = await Order.findOne({ orderNumber: "NRJ-SECURITY-FIXTURE" });
          await Review.deleteMany({ user: buyer._id });
          const now = new Date();
          await Order.updateOne(
            { _id: order._id },
            {
              $set: {
                status: "delivered",
                nextReviewReminderAt: now,
                reviewReminderStoppedAt: null,
                reviewReminderProcessingAt: null,
                reviewReminderCount: 0,
                lastReviewReminderAt: null,
              },
            },
          );
          for (let i = 0; i < 4; i++)
            await processDueReviewReminders({ now: new Date(now.getTime() + i * 86400000) });
          const current = await Order.findById(order._id);
          assert.equal(current.reviewReminderCount, 3);
          assert.ok(current.reviewReminderStoppedAt);
          const notification = await Notification.findOne({
            eventKey: `review-reminder:${order._id}`,
          });
          assert.equal(
            (
              await request(
                "PATCH",
                `/notifications/${notification._id}/dismiss-review`,
                superAdmin,
              )
            ).status,
            404,
          );
          assert.equal(
            (await request("PATCH", `/notifications/${notification._id}/dismiss-review`, buyer))
              .status,
            200,
          );
          assert.equal((await Notification.findById(notification._id)).data.dismissed, true);
          assert.equal(
            (
              await request("PATCH", "/notifications/preferences", buyer, {
                reviewRemindersEnabled: false,
              })
            ).status,
            200,
          );
          assert.equal(
            await createUserNotification({
              user: buyer._id,
              type: "review",
              title: "Review",
              message: "Fixture",
            }),
            null,
          );
        },
      );
    } finally {
      if (server) await new Promise((resolve) => server.close(resolve));
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
