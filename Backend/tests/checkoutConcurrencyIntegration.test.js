// Opt-in integration test. Use a disposable MongoDB replica set, never the live database.
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { orderMonth, orderSequence } from "../utils/orderNumber.js";

const uri = process.env.CHECKOUT_TEST_MONGO_URI;

test(
  "checkout idempotency, abandonment and order numbering through real routes",
  { skip: !uri },
  async (t) => {
    process.env.JWT_SECRET = randomBytes(32).toString("hex");
    process.env.CLIENT_URL = "http://localhost:5173";
    const { default: mongoose } = await import("mongoose");
    const { default: express } = await import("express");
    const { default: User } = await import("../models/User.js");
    const { default: Category } = await import("../models/Category.js");
    const { default: Product } = await import("../models/Product.js");
    const { default: Inventory } = await import("../models/Inventory.js");
    const { default: InventoryMovement } = await import("../models/InventoryMovement.js");
    const { default: Coupon } = await import("../models/Coupon.js");
    const { default: Order, ensureCheckoutIndexes } = await import("../models/Order.js");
    const { default: OrderCounter, allocateOrderNumber } =
      await import("../models/OrderCounter.js");
    const { default: CheckoutAttempt, ensureCheckoutAttemptIndex } =
      await import("../models/CheckoutAttempt.js");
    const { default: Notification } = await import("../models/Notification.js");
    const { default: EmailOutbox } = await import("../models/EmailOutbox.js");
    const { default: orderRoutes } = await import("../routes/orderRoutes.js");
    const { errorHandler } = await import("../middleware/error.js");
    const { generateToken } = await import("../utils/token.js");
    const dbName = `nriju_checkout_test_${randomBytes(8).toString("hex")}`;
    let server;
    await mongoose.connect(uri, { dbName });
    try {
      await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
      await ensureCheckoutIndexes();
      await ensureCheckoutAttemptIndex();
      const user = await User.create({
        name: "Checkout user",
        email: "first@example.test",
        password: "fixture-password-long",
        isVerified: true,
      });
      const other = await User.create({
        name: "Other user",
        email: "second@example.test",
        password: "fixture-password-long",
        isVerified: true,
      });
      const category = await Category.create({ name: "Fixture" });
      const product = await Product.create({
        name: "Fixture food",
        description: "Fixture",
        price: 100000,
        costPrice: 50000,
        category: category._id,
        productType: "packaged",
        stock: 1,
      });
      const batch = await Inventory.create({
        product: product._id,
        batch: "FIXTURE",
        quantity: 1,
        unitCost: 50000,
      });
      const coupon = await Coupon.create({
        code: "FIXTURE",
        type: "flat",
        value: 100,
        expiryDate: new Date(Date.now() + 86400000),
        usageLimit: 1,
      });
      const address = {
        name: "Fixture",
        phone: "08000000000",
        line1: "Fixture",
        city: "Lagos",
        state: "Lagos",
      };
      const payload = {
        items: [{ productId: String(product._id), quantity: 1 }],
        deliveryMethod: "own",
        paymentMethod: "pay_on_delivery",
        shippingAddress: address,
      };
      const month = orderMonth();
      // Legacy orders keep their existing reference. Seed from the largest suffix, not count.
      const historical = await Order.create({
        orderNumber: `NRJ-${month}-10000`,
        user: user._id,
        items: [],
        shippingAddress: address,
        deliveryMethod: "own",
        subtotal: 100,
        total: 100,
      });
      const app = express();
      app.use(express.json());
      app.use("/orders", orderRoutes);
      app.use(errorHandler);
      server = await new Promise((resolve) => {
        const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
      });
      const base = `http://127.0.0.1:${server.address().port}/orders`;
      const request = async (key, body, actor = user, path = "", method = "POST") => {
        const response = await fetch(`${base}${path}`, {
          method,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${generateToken(actor._id, actor.sessionVersion)}`,
            ...(key ? { "Idempotency-Key": key } : {}),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        return { status: response.status, data: await response.json() };
      };
      const key = randomUUID();
      let saved;
      await t.test(
        "required key and concurrent identical submissions create one order and one reservation",
        async () => {
          assert.equal((await request(null, payload)).status, 400);
          const results = await Promise.all(
            Array.from({ length: 4 }, () => request(key, { ...payload, couponCode: coupon.code })),
          );
          assert.deepEqual(results.map((result) => result.status).sort(), [200, 200, 200, 201]);
          saved = results[0].data.data;
          assert.equal(orderSequence(saved.orderNumber, month), 10001);
          assert.ok(results.every((result) => result.data.data._id === saved._id));
          assert.equal(await Order.countDocuments({ checkoutKey: key }), 1);
          assert.equal((await Inventory.findById(batch._id)).quantity, 0);
          assert.equal(
            await InventoryMovement.countDocuments({ referenceId: saved._id, type: "sale" }),
            1,
          );
          assert.equal((await Coupon.findById(coupon._id)).usedCount, 1);
          assert.equal(
            await Notification.countDocuments({ eventKey: `order:${saved._id}:received` }),
            1,
          );
          assert.equal(
            await EmailOutbox.countDocuments({ eventKey: `email:order:${saved._id}:received` }),
            1,
          );
          assert.equal(saved.checkoutKey, undefined);
          assert.equal(saved.checkoutFingerprint, undefined);
        },
      );
      await t.test(
        "replay ignores subsequent stock, coupon and price changes; lookup is owner-only",
        async () => {
          await Product.updateOne({ _id: product._id }, { $set: { price: 200000 } });
          const replay = await request(key, { ...payload, couponCode: coupon.code });
          assert.equal(replay.status, 200);
          assert.equal(replay.data.data.total, saved.total);
          assert.equal(
            (await request(key, undefined, user, "/checkout-attempt", "GET")).data.data._id,
            saved._id,
          );
          assert.equal(
            (await request(key, undefined, other, "/checkout-attempt", "GET")).status,
            404,
          );
          assert.equal(
            (await request(key, { ...payload, paymentMethod: "paystack", couponCode: coupon.code }))
              .status,
            409,
          );
          const close = await request(key, {}, user, "/checkout-attempt/close");
          assert.equal(close.data.data.state, "completed");
          assert.equal(close.data.data.order._id, saved._id);
          assert.equal((await Order.findById(saved._id)).status, "confirmed");
        },
      );
      await t.test(
        "failure leaves no reservation; a closed attempt cannot be submitted late",
        async () => {
          const failedKey = randomUUID();
          assert.equal((await request(failedKey, payload)).status, 409);
          assert.equal(await Order.countDocuments({ checkoutKey: failedKey }), 0);
          const close = await request(failedKey, {}, user, "/checkout-attempt/close");
          assert.equal(close.data.data.state, "abandoned");
          await Inventory.updateOne({ _id: batch._id }, { $set: { quantity: 20 } });
          await Product.updateOne({ _id: product._id }, { $set: { stock: 20 } });
          assert.equal((await request(failedKey, payload)).status, 409);
          const unsubmitted = randomUUID();
          assert.equal(
            (await request(unsubmitted, {}, user, "/checkout-attempt/close")).data.data.state,
            "abandoned",
          );
          assert.equal((await request(unsubmitted, payload)).status, 409);
          assert.equal((await Inventory.findById(batch._id)).quantity, 20);
        },
      );
      await t.test(
        "same UUID is independent for another user; close-versus-create cannot produce an abandoned order",
        async () => {
          assert.equal((await request(key, payload, other)).status, 201);
          const raceKey = randomUUID();
          const [created, closed] = await Promise.all([
            request(raceKey, payload),
            request(raceKey, {}, user, "/checkout-attempt/close"),
          ]);
          assert.equal(closed.status, 200);
          const count = await Order.countDocuments({ user: user._id, checkoutKey: raceKey });
          if (closed.data.data.state === "completed") {
            assert.ok([200, 201].includes(created.status));
            assert.equal(count, 1);
          } else {
            assert.equal(closed.data.data.state, "abandoned");
            assert.equal(created.status, 409);
            assert.equal(count, 0);
          }
          assert.equal(await CheckoutAttempt.countDocuments({ user: user._id, key: raceKey }), 1);
        },
      );
      await t.test(
        "parallel distinct orders receive unique numbers; deleting an order never rewinds the counter",
        async () => {
          const responses = await Promise.all(
            Array.from({ length: 4 }, () => request(randomUUID(), payload)),
          );
          assert.ok(responses.every((response) => response.status === 201));
          const references = responses.map((response) => response.data.data.orderNumber);
          assert.equal(new Set(references).size, 4);
          const before = (await OrderCounter.findById(month)).sequence;
          await Order.deleteOne({ _id: historical._id });
          const allocated = await Promise.all(
            Array.from({ length: 8 }, () => allocateOrderNumber(Order)),
          );
          assert.equal(new Set(allocated).size, 8);
          assert.ok(allocated.every((number) => orderSequence(number, month) > before));
        },
      );
      await t.test(
        "coupon limit is reserved by pending orders and released on verified cancellation",
        async () => {
          const { expirePendingPaymentOrders } = await import("../services/orderExpiryService.js");
          const limited = await Coupon.create({
            code: "LIMITED",
            type: "flat",
            value: 100,
            expiryDate: new Date(Date.now() + 86400000),
            usageLimit: 1,
          });
          const online = { ...payload, paymentMethod: "paystack", couponCode: limited.code };
          const results = await Promise.all([
            request(randomUUID(), online, user),
            request(randomUUID(), online, other),
          ]);
          assert.deepEqual(results.map((result) => result.status).sort(), [201, 409]);
          const winner = results.find((result) => result.status === 201).data.data;
          assert.equal((await Coupon.findById(limited._id)).usedCount, 0);
          await Order.updateOne({ _id: winner._id }, { $set: { paymentExpiresAt: new Date(0) } });
          await expirePendingPaymentOrders();
          assert.equal((await Order.findById(winner._id)).status, "cancelled");
          assert.equal(
            (await request(randomUUID(), { ...payload, couponCode: limited.code })).status,
            201,
          );
          assert.equal((await Coupon.findById(limited._id)).usedCount, 1);
          assert.equal((await request(randomUUID(), online)).status, 409);
        },
      );
      await t.test(
        "category coupons discount only eligible merchandise and reject invalid percentages",
        async () => {
          const { calculateCheckoutPricing } =
            await import("../services/checkoutPricingService.js");
          const otherCategory = await Category.create({ name: "Other category" });
          const otherProduct = await Product.create({
            name: "Other fixture food",
            description: "Fixture",
            price: 100000,
            category: otherCategory._id,
            productType: "packaged",
          });
          const scoped = await Coupon.create({
            code: "SCOPED",
            type: "percent",
            value: 10,
            expiryDate: new Date(Date.now() + 86400000),
            applicableCategories: [category._id],
          });
          const quote = await calculateCheckoutPricing({
            items: [
              { productId: String(product._id), quantity: 2 },
              { productId: String(otherProduct._id), quantity: 1 },
            ],
            deliveryMethod: "own",
            couponCode: scoped.code,
            checkStock: false,
          });
          assert.equal(quote.subtotalKobo, 500000);
          assert.equal(quote.discountKobo, 40000);
          await assert.rejects(
            Coupon.create({
              code: "INVALID",
              type: "percent",
              value: 101,
              expiryDate: new Date(Date.now() + 86400000),
            }),
            { name: "ValidationError" },
          );
        },
      );
      await t.test(
        "daily preparation capacity is not oversold by concurrent checkout",
        async () => {
          const limited = await Product.create({
            name: "Daily limit fixture",
            description: "Fixture",
            price: 100000,
            category: category._id,
            productType: "cooked",
            maxDailyQty: 1,
          });
          await Inventory.create({ product: limited._id, batch: "DAILY-FIXTURE", quantity: 10 });
          const body = { ...payload, items: [{ productId: String(limited._id), quantity: 1 }] };
          const results = await Promise.all([
            request(randomUUID(), body, user),
            request(randomUUID(), body, other),
          ]);
          assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
          assert.equal(await Order.countDocuments({ "items.product": limited._id }), 1);
        },
      );
      await t.test("stale inventory count cannot overwrite a new stock reservation", async () => {
        const { adjustStockToCount, computeAvailableStock } =
          await import("../services/inventoryService.js");
        const actual = await computeAvailableStock(product._id);
        const session = await mongoose.startSession();
        try {
          await assert.rejects(
            session.withTransaction(() =>
              adjustStockToCount({
                productId: product._id,
                quantity: actual + 1,
                expectedStock: actual + 2,
                session,
              }),
            ),
            { status: 409 },
          );
          assert.equal(await computeAvailableStock(product._id), actual);
        } finally {
          await session.endSession();
        }
      });
    } finally {
      if (server) await new Promise((resolve) => server.close(resolve));
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
