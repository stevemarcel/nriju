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
    process.env.SALT = "4";
    process.env.CLIENT_URL = "http://localhost:5173";
    // No gateway calls are needed for these fixture orders.
    delete process.env.PAYSTACK_SECRET_KEY;
    const { default: mongoose } = await import("mongoose");
    const { default: express } = await import("express");
    const { default: User, ensureSingleSuperAdminIndex } = await import("../models/User.js");
    const { default: Product } = await import("../models/Product.js");
    const { default: Category } = await import("../models/Category.js");
    const { default: Inventory } = await import("../models/Inventory.js");
    const { default: Order } = await import("../models/Order.js");
    const { default: adminRoutes } = await import("../routes/adminRoutes.js");
    const { default: productRoutes } = await import("../routes/productRoutes.js");
    const { default: cartRoutes } = await import("../routes/cartRoutes.js");
    const { default: wishlistRoutes } = await import("../routes/wishlistRoutes.js");
    const { default: paymentRoutes } = await import("../routes/paymentRoutes.js");
    const { default: orderRoutes } = await import("../routes/orderRoutes.js");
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
      app.use("/admin", adminRoutes);
      app.use("/products", productRoutes);
      app.use("/cart", cartRoutes);
      app.use("/wishlist", wishlistRoutes);
      app.use("/payments", paymentRoutes);
      app.use("/orders", orderRoutes);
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
    } finally {
      if (server) await new Promise((resolve) => server.close(resolve));
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
