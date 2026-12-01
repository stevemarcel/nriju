// Opt-in: use a disposable, transaction-capable replica set. No real payments or email delivery.
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
const uri = process.env.FULFILMENT_TEST_MONGO_URI;
test(
  "checkout to handoff across all supported fulfilment/payment routes",
  { skip: !uri },
  async (t) => {
    process.env.CLIENT_URL = "https://nriju.example";
    process.env.HANDOFF_OTP_SECRET = "fulfilment-test-only-not-a-real-secret";
    process.env.PAYSTACK_SECRET_KEY = "sk_test_fixture_not_real";
    const { default: mongoose } = await import("mongoose");
    const { default: Order } = await import("../models/Order.js");
    const { default: User } = await import("../models/User.js");
    const { default: Product } = await import("../models/Product.js");
    const { default: Category } = await import("../models/Category.js");
    const { default: Inventory } = await import("../models/Inventory.js");
    const { default: PickupLocation } = await import("../models/PickupLocation.js");
    const { default: Payment } = await import("../models/Payment.js");
    const { default: Receipt } = await import("../models/PaymentReceipt.js");
    const { default: Notification } = await import("../models/Notification.js");
    const { default: EmailOutbox } = await import("../models/EmailOutbox.js");
    const { createOrder, updateOrderStatus } = await import("../controllers/orderController.js");
    const {
      assignCourier,
      startDelivery,
      listCourierOrders,
      getHandoffCode,
      confirmCollection,
      confirmPrepaidHandoff,
      reconcileCollection,
    } = await import("../controllers/courierController.js");
    const { confirmPickup, reissuePickupCode } = await import("../controllers/pickupController.js");
    const { applyGatewayResult } = await import("../services/paystackService.js");
    const dbName = `nriju_fulfilment_test_${randomBytes(8).toString("hex")}`;
    await mongoose.connect(uri, { dbName });
    const call = (handler, user, id, body = {}) =>
      new Promise((resolve, reject) => {
        const req = {
          user,
          params: { id: String(id) },
          body,
          query: {},
          get: (name) => (name === "Idempotency-Key" ? randomUUID() : ""),
          ip: "127.0.0.1",
        };
        const res = {
          status() {
            return this;
          },
          set() {
            return this;
          },
          json(data) {
            resolve({ data, activity: req.activity });
            return this;
          },
        };
        Promise.resolve(handler(req, res, reject)).catch(reject);
      });
    const conflict = (error) => error.statusCode === 409;
    const load = (id) => Order.findById(id).select("+handoffOtpVersion");
    try {
      await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
      const createUser = (role, patch = {}) =>
        User.create({
          name: `Test ${role}`,
          email: `${role}@example.test`,
          password: "fixture-password-long",
          role,
          isVerified: true,
          staffAuthenticatorReady: role === "admin",
          ...patch,
        });
      const customer = await createUser("customer");
      const admin = await createUser("admin");
      const courier = await createUser("courier");
      const otherCourier = await createUser("courier", { email: "othercourier@example.test" });
      const location = await PickupLocation.create({
        name: "Test pickup",
        code: "FIXTURE-A",
        addressLine: "Test street",
        city: "Lagos",
        state: "Lagos",
      });
      const otherLocation = await PickupLocation.create({
        name: "Other pickup",
        code: "FIXTURE-B",
        addressLine: "Test street",
        city: "Lagos",
        state: "Lagos",
      });
      const staff = await createUser("pickupStaff", { pickupLocationIds: [location._id] });
      const wrongStaff = await createUser("pickupStaff", {
        email: "otherstaff@example.test",
        pickupLocationIds: [otherLocation._id],
      });
      const category = await Category.create({ name: "Test food" });
      const product = await Product.create({
        name: "Test packaged food",
        description: "Fixture",
        price: 100000,
        costPrice: 50000,
        category: category._id,
        productType: "packaged",
        stock: 30,
      });
      await Inventory.create({
        product: product._id,
        batch: "FIXTURE-BATCH",
        quantity: 30,
        unitCost: 50000,
      });
      const address = {
        name: "Fixture",
        phone: "08000000000",
        line1: "Fixture",
        city: "Lagos",
        state: "Lagos",
      };
      const place = async (deliveryMethod, paymentMethod) => {
        const result = await call(createOrder, customer, "", {
          deliveryMethod,
          paymentMethod,
          shippingAddress: address,
          items: [{ productId: String(product._id), quantity: 1 }],
          ...(deliveryMethod === "pickup" ? { pickupLocationId: String(location._id) } : {}),
        });
        return load(result.data.data._id);
      };
      const pay = async (order) => {
        const p = await Payment.create({
          order: order._id,
          paystackRef: `fixture-${order._id}`,
          provider: "paystack",
          amount: order.total,
          status: "pending",
        });
        const gateway = {
          reference: p.paystackRef,
          domain: "test",
          status: "success",
          currency: "NGN",
          amount: order.total,
          requested_amount: order.total,
          fees: 0,
          paid_at: new Date().toISOString(),
          channel: "card",
          metadata: {
            orderId: String(order._id),
            orderNumber: order.orderNumber,
            userId: String(customer._id),
          },
        };
        await applyGatewayResult(p._id, gateway);
        await applyGatewayResult(p._id, gateway);
        assert.equal((await load(order._id)).paymentStatus, "paid");
        assert.equal(await Receipt.countDocuments({ order: order._id }), 1);
        assert.equal(
          await EmailOutbox.countDocuments({ eventKey: `email:receipt:${order._id}` }),
          1,
        );
      };
      const change = (o, status, extra = {}) =>
        call(updateOrderStatus, admin, o._id, { status, ...extra });
      const code = async (o) => (await call(getHandoffCode, customer, o._id)).data.data.code;
      const verifyCompleted = async (o, expectedStatus, expectedPayment) => {
        const current = await load(o._id);
        assert.equal(current.status, expectedStatus);
        assert.equal(current.paymentStatus, expectedPayment);
        assert.ok(current.completedAt);
        assert.ok(current.salesCountedAt);
        assert.ok(current.nextReviewReminderAt);
        assert.equal(await Receipt.countDocuments({ order: o._id }), 1);
        assert.equal(await EmailOutbox.countDocuments({ eventKey: `email:receipt:${o._id}` }), 1);
        assert.equal(
          await Notification.countDocuments({
            eventKey: `order:${o._id}:status:${expectedStatus}`,
          }),
          1,
        );
        assert.equal(await Payment.countDocuments({ order: o._id }), 1);
        await assert.rejects(change(o, "preparing"), conflict);
        await assert.rejects(change(o, "refunded"), conflict);
      };
      for (const [deliveryMethod, paymentMethod] of [
        ["own", "paystack"],
        ["own", "pay_on_delivery"],
        ["pickup", "paystack"],
        ["pickup", "pay_at_pickup"],
        ["thirdparty", "paystack"],
      ]) {
        await t.test(`${deliveryMethod}: ${paymentMethod}`, async () => {
          const order = await place(deliveryMethod, paymentMethod);
          const online = paymentMethod === "paystack";
          assert.equal(order.status, online ? "pending" : "confirmed");
          assert.equal(order.paymentStatus, online ? "pending" : "unpaid");
          assert.equal(await Receipt.countDocuments({ order: order._id }), 0);
          if (online) {
            await assert.rejects(change(order, "preparing"), conflict);
            await pay(order);
          }
          assert.equal((await load(order._id)).status, "confirmed");
          await change(order, "preparing");
          const ready = deliveryMethod === "pickup" ? "ready_for_pickup" : "ready_for_delivery";
          await assert.rejects(
            change(order, deliveryMethod === "pickup" ? "ready_for_delivery" : "ready_for_pickup"),
            conflict,
          );
          await assert.rejects(
            call(updateOrderStatus, admin, order._id, {
              deliveryMethod: deliveryMethod === "pickup" ? "own" : "pickup",
            }),
            conflict,
          );
          if (deliveryMethod === "own") {
            await call(assignCourier, admin, order._id, { courierId: courier._id });
            await assert.rejects(call(startDelivery, courier, order._id), conflict);
          } else
            await assert.rejects(
              call(assignCourier, admin, order._id, { courierId: courier._id }),
              conflict,
            );
          await change(order, ready);
          assert.equal(
            await Notification.countDocuments({ eventKey: `order:${order._id}:status:${ready}` }),
            1,
          );
          assert.equal(
            await EmailOutbox.countDocuments({
              eventKey: `email:order:${order._id}:status:${ready}`,
            }),
            1,
          );
          if (deliveryMethod === "own") {
            const queue = await call(listCourierOrders, courier, order._id);
            assert.ok(
              queue.data.data.some(
                (o) => String(o._id) === String(order._id) && o.canStartDelivery,
              ),
            );
            await call(startDelivery, courier, order._id);
            await assert.rejects(
              call(assignCourier, admin, order._id, { courierId: otherCourier._id }),
              conflict,
            );
            const otp = await code(order);
            const handler = online ? confirmPrepaidHandoff : confirmCollection;
            const payload = online ? { otp } : { otp, method: "cash", amount: order.total };
            await assert.rejects(call(handler, otherCourier, order._id, payload));
            const incorrect = otp === "000000" ? "000001" : "000000";
            await assert.rejects(
              call(handler, courier, order._id, { ...payload, otp: incorrect }),
              conflict,
            );
            assert.equal((await load(order._id)).handoffOtpAttemptCount, 1);
            if (!online)
              await assert.rejects(
                call(handler, courier, order._id, { ...payload, amount: order.total - 1 }),
                conflict,
              );
            await call(handler, courier, order._id, payload);
            await assert.rejects(call(handler, courier, order._id, payload));
          } else if (deliveryMethod === "pickup") {
            const otp = await code(order);
            const payload = online
              ? { otp }
              : { otp, method: "transfer", amount: order.total, reference: "FIXTURE-TRANSFER" };
            await assert.rejects(call(confirmPickup, wrongStaff, order._id, payload));
            if (!online)
              await assert.rejects(
                call(confirmPickup, staff, order._id, { ...payload, amount: order.total - 1 }),
              );
            await assert.rejects(call(reissuePickupCode, staff, order._id), conflict);
            await call(confirmPickup, staff, order._id, payload);
            await assert.rejects(call(confirmPickup, staff, order._id, payload));
          } else {
            await assert.rejects(change(order, "delivered"), conflict);
            await assert.rejects(change(order, "on_the_way"), conflict);
            await change(order, "on_the_way", {
              logisticsProvider: "Fixture carrier",
              trackingCode: "FIXTURE-TRACK",
            });
            await assert.rejects(change(order, "delivered"), conflict);
            await assert.rejects(call(getHandoffCode, customer, order._id), conflict);
            await change(order, "delivered", {
              deliveryEvidence: "Provider delivery proof fixture",
            });
          }
          await verifyCompleted(
            order,
            deliveryMethod === "pickup" ? "picked_up" : "delivered",
            online ? "paid" : "collected",
          );
          if (!online) {
            await call(reconcileCollection, admin, order._id);
            assert.equal((await load(order._id)).paymentStatus, "reconciled");
            assert.equal((await Payment.findOne({ order: order._id })).status, "reconciled");
            await assert.rejects(call(reconcileCollection, admin, order._id), conflict);
            assert.equal(await Receipt.countDocuments({ order: order._id }), 1);
          }
        });
      }
      assert.equal((await Product.findById(product._id)).salesCount, 5);
      assert.equal((await Inventory.findOne({ product: product._id })).quantity, 25);
      await t.test(
        "legacy wrong-method readiness repair and cancellation release once",
        async () => {
          const order = await place("own", "pay_on_delivery");
          await Order.updateOne(
            { _id: order._id },
            {
              $set: {
                status: "ready_for_pickup",
                handoffOtpVersion: "legacy",
                handoffOtpExpiresAt: new Date(Date.now() + 600000),
              },
            },
          );
          await change(order, "ready_for_delivery");
          assert.equal((await load(order._id)).handoffOtpVersion, undefined);
          await change(order, "cancelled");
          await change(order, "cancelled");
          assert.equal((await Inventory.findOne({ product: product._id })).quantity, 25);
          assert.equal(await Receipt.countDocuments({ order: order._id }), 0);
        },
      );
    } finally {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
