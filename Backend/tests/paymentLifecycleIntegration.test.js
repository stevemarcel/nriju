// Opt-in only. Uses a disposable, uniquely named database on a transaction-capable
// replica set; calls the real transaction service with deterministic gateway fixtures.
// Does not contact Paystack or Brevo, and does not start workers.
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
const uri = process.env.PAYMENT_TEST_MONGO_URI;
test("payment lifecycle MongoDB transaction and idempotency", { skip: !uri }, async (t) => {
  process.env.PAYSTACK_SECRET_KEY = "sk_test_fixture_not_a_real_key";
  process.env.CLIENT_URL = "https://nriju.example";
  const { default: mongoose } = await import("mongoose");
  const { default: Order } = await import("../models/Order.js");
  const { default: Payment } = await import("../models/Payment.js");
  const { default: User } = await import("../models/User.js");
  const { default: Coupon } = await import("../models/Coupon.js");
  const { default: Receipt } = await import("../models/PaymentReceipt.js");
  const { default: Outbox } = await import("../models/EmailOutbox.js");
  const { default: Notification } = await import("../models/Notification.js");
  const { default: Activity } = await import("../models/ActivityLog.js");
  const { applyGatewayResult } = await import("../services/paystackService.js");
  const dbName = `nriju_payment_test_${randomBytes(8).toString("hex")}`;
  await mongoose.connect(uri, { dbName });
  try {
    // * Models to initialize.
    const modelsToInitialize = [
      Order,
      Payment,
      User,
      Coupon,
      Receipt,
      Outbox,
      Notification,
      Activity,
    ];
    await Promise.all(modelsToInitialize.map((m) => m.init()));
    const user = await User.create({
      email: "payment-fixture@example.test",
      password: "fixture-password-long",
      name: "Test Customer",
      isVerified: true,
    });
    const create = async (suffix, patch = {}) => {
      const order = await Order.create({
        orderNumber: `NRJ-TEST-${suffix}`,
        user: user._id,
        items: [
          { product: new mongoose.Types.ObjectId(), name: "Fixture", price: 450000, quantity: 1 },
        ],
        shippingAddress: {
          name: "Fixture",
          phone: "08000000000",
          line1: "Fixture",
          city: "Lagos",
          state: "Lagos",
        },
        deliveryMethod: "own",
        subtotal: 450000,
        vatAmount: 33750,
        total: 483750,
        paymentMethod: "paystack",
        paymentStatus: "pending",
        status: "pending",
        paymentExpiresAt: new Date(Date.now() + 600000),
        ...patch,
      });
      const p = await Payment.create({
        order: order._id,
        paystackRef: `fixture-${suffix}`,
        amount: order.total,
        status: "pending",
        provider: "paystack",
      });
      const data = {
        status: "success",
        reference: p.paystackRef,
        domain: "test",
        currency: "NGN",
        amount: 501270,
        requested_amount: 483750,
        fees: 17520,
        paid_at: "2026-12-01T13:53:00Z",
        channel: "bank_transfer",
        metadata: {
          orderId: String(order._id),
          orderNumber: order.orderNumber,
          userId: String(user._id),
        },
      };
      return { order, p, data };
    };
    await t.test(
      "fee-inclusive confirmation is atomic and replay creates no second receipt or email",
      async () => {
        const { order, p, data } = await create("paid");
        await applyGatewayResult(p._id, data);
        await applyGatewayResult(p._id, data);
        const result = await Order.findById(order._id);
        assert.equal(result.status, "confirmed");
        assert.equal(result.paymentStatus, "paid");
        const receipt = await Receipt.findOne({ order: order._id });
        assert.equal(receipt.snapshot.chargedAmount, 501270);
        assert.equal(receipt.snapshot.customerFee, 17520);
        assert.equal(await Receipt.countDocuments({ order: order._id }), 1);
        assert.equal(await Outbox.countDocuments({ eventKey: `email:receipt:${order._id}` }), 1);
        assert.equal(
          await Activity.countDocuments({
            entityId: order._id,
            action: "payment.paystack_confirmed",
          }),
          1,
        );
        const second = await Payment.create({
          order: order._id,
          paystackRef: "duplicate-paid",
          amount: order.total,
          status: "pending",
          provider: "paystack",
        });
        await applyGatewayResult(second._id, { ...data, reference: second.paystackRef });
        assert.equal((await Payment.findById(second._id)).reviewReason, "duplicate_payment");
        assert.equal((await Order.findById(order._id)).paymentStatus, "paid");
        assert.equal(await Receipt.countDocuments({ order: order._id }), 1);
      },
    );
    await t.test(
      "mismatch is persisted and never creates a receipt; a valid recheck can resolve it",
      async () => {
        const { order, p, data } = await create("mismatch");
        await applyGatewayResult(p._id, { ...data, amount: 1 });
        assert.equal((await Payment.findById(p._id)).status, "review");
        assert.equal((await Order.findById(order._id)).paymentReviewRequired, true);
        assert.equal(await Receipt.countDocuments({ order: order._id }), 0);
        await applyGatewayResult(p._id, data);
        assert.equal((await Order.findById(order._id)).paymentReviewRequired, false);
        assert.equal(await Receipt.countDocuments({ order: order._id }), 1);
      },
    );
    await t.test(
      "late success does not reopen cancelled order or issue fulfilment receipt",
      async () => {
        const { order, p, data } = await create("late", {
          status: "cancelled",
          paymentStatus: "failed",
          stockRestoredAt: new Date(),
        });
        await applyGatewayResult(p._id, data);
        const updated = await Order.findById(order._id);
        assert.equal(updated.status, "cancelled");
        assert.equal(updated.paymentReviewRequired, true);
        assert.equal((await Payment.findById(p._id)).reviewReason, "late_payment");
        assert.equal(await Receipt.countDocuments({ order: order._id }), 0);
      },
    );
    await t.test("pending is not failure, terminal unpaid result does not confirm", async () => {
      const { order, p, data } = await create("pending");
      await applyGatewayResult(p._id, { ...data, status: "pending" });
      assert.equal((await Order.findById(order._id)).paymentStatus, "pending");
      await applyGatewayResult(p._id, { ...data, status: "abandoned" });
      assert.equal((await Order.findById(order._id)).paymentStatus, "failed");
      assert.equal(await Receipt.countDocuments({ order: order._id }), 0);
    });
    await t.test(
      "verified payment converts a pending coupon reservation into one redemption",
      async () => {
        const { countCouponReservations } = await import("../services/couponService.js");
        const coupon = await Coupon.create({
          code: "PAYMENT",
          type: "flat",
          value: 100,
          usageLimit: 1,
          expiryDate: new Date(Date.now() + 86400000),
        });
        const { order, p, data } = await create("coupon", { coupon: coupon._id });
        assert.equal(await countCouponReservations(coupon._id), 1);
        await applyGatewayResult(p._id, data);
        await applyGatewayResult(p._id, data);
        assert.equal(await countCouponReservations(coupon._id), 0);
        assert.equal((await Coupon.findById(coupon._id)).usedCount, 1);
        assert.ok((await Order.findById(order._id)).couponRedeemedAt);
      },
    );
  } finally {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
