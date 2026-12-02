// Opt-in only: isolated database, real transactions, simulated Paystack responses.
// No requests to Paystack, no live email, no workers or production database changes.
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

const uri = process.env.REFUND_TEST_MONGO_URI;
test("verified full-refund lifecycle and payment review isolation", { skip: !uri }, async (t) => {
  process.env.PAYSTACK_SECRET_KEY = "sk_test_fixture_only";
  process.env.CLIENT_URL = "https://nriju.example";
  process.env.SALT = "4";
  const { default: mongoose } = await import("mongoose");
  const { default: User } = await import("../models/User.js");
  const { default: Order } = await import("../models/Order.js");
  const { default: Payment } = await import("../models/Payment.js");
  const { default: Challenge } = await import("../models/StaffVerification.js");
  const { default: Outbox } = await import("../models/EmailOutbox.js");
  const { default: Notification } = await import("../models/Notification.js");
  const { default: Activity } = await import("../models/ActivityLog.js");
  const { default: Receipt } = await import("../models/PaymentReceipt.js");
  const { authorizeRefund, refreshRefund, applyRefundEvidence, flagExternalRefund } =
    await import("../services/refundService.js");
  const { applyGatewayResult } = await import("../services/paystackService.js");
  const { findRefundConfirmation } = await import("../services/refundConfirmationService.js");
  const { escalateExpiredPayment } = await import("../services/orderExpiryService.js");
  const dbName = `nriju_refund_test_${randomBytes(8).toString("hex")}`;
  await mongoose.connect(uri, { dbName });
  try {
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
    const owner = await User.create({
      name: "Fixture owner",
      email: "owner@example.test",
      password: "fixture-password-long",
      role: "superAdmin",
      isVerified: true,
      staffAuthenticatorReady: true,
    });
    const customer = await User.create({
      name: "Fixture customer",
      email: "customer@example.test",
      password: "fixture-password-long",
      isVerified: true,
    });
    const admin = await User.create({
      name: "Fixture admin",
      email: "admin@example.test",
      password: "fixture-password-long",
      role: "admin",
      isVerified: true,
      staffAuthenticatorReady: true,
    });
    const ctx = { user: owner, sid: "fixture-session" };
    const grant = async (payment, actor = ctx) =>
      (
        await Challenge.create({
          user: actor.user._id,
          kind: "step",
          sid: actor.sid,
          version: actor.user.sessionVersion,
          purpose: "payment:refund",
          resource: String(payment._id),
          primaryAt: new Date(),
          factorAt: new Date(),
          factorMethod: "totp",
          expiresAt: new Date(Date.now() + 600000),
        })
      )._id;
    let transactionId = 100;
    const fixture = async (name, kind) => {
      const ref = `fixture-${name}`;
      const order = await Order.create({
        orderNumber: `NRJ-TEST-${name}`,
        user: customer._id,
        items: [
          { product: new mongoose.Types.ObjectId(), name: "Food", price: 10000, quantity: 1 },
        ],
        shippingAddress: {
          name: "Fixture",
          phone: "08000000000",
          line1: "Fixture",
          city: "Lagos",
          state: "Lagos",
        },
        deliveryMethod: "own",
        subtotal: 10000,
        total: 10000,
        paymentMethod: "paystack",
        paymentStatus: kind === "late" ? "failed" : "paid",
        status: kind === "late" ? "cancelled" : "confirmed",
        paymentRef: kind === "late" ? undefined : kind === "duplicate" ? `${ref}-original` : ref,
        stockRestoredAt: kind === "late" ? new Date() : null,
        paymentReviewRequired: kind !== "primary",
      });
      const payment = await Payment.create({
        order: order._id,
        provider: "paystack",
        amount: 10000,
        chargedAmount: 10150,
        paystackRef: ref,
        status: kind === "primary" ? "success" : "review",
        reviewReason: kind === "primary" ? "" : `${kind}_payment`,
        gatewayDomain: "test",
        gatewayStatus: "success",
        paidAt: new Date(),
      });
      if (kind === "duplicate")
        await Payment.create({
          order: order._id,
          provider: "paystack",
          amount: 10000,
          chargedAmount: 10150,
          paystackRef: order.paymentRef,
          status: "success",
          gatewayDomain: "test",
          paidAt: new Date(),
        });
      const charge = {
        id: transactionId++,
        status: "success",
        reference: ref,
        domain: "test",
        currency: "NGN",
        amount: 10150,
        requested_amount: 10000,
        fees: 150,
        paid_at: new Date().toISOString(),
        metadata: {
          orderId: String(order._id),
          orderNumber: order.orderNumber,
          userId: String(customer._id),
        },
      };
      const state = { evidence: null, calls: [], loseResponse: false, missCreate: false };
      const gateway = async ({ path, method, body }) => {
        state.calls.push({ path, method, body });
        if (path.startsWith("/transaction/verify/")) return { status: true, data: charge };
        if (path.startsWith("/refund?"))
          return { status: true, data: state.evidence ? [state.evidence] : [] };
        if (path === "/refund" && method === "POST") {
          assert.equal(body.reference, `NRJ-RF-${payment._id}`);
          assert.equal(body.amount, 10150);
          assert.equal(body.transaction, charge.id);
          if (state.missCreate) throw new Error("Request did not reach gateway");
          state.evidence ??= {
            reference: body.reference,
            transaction: charge.id,
            id: charge.id + 1000,
            domain: "test",
            currency: "NGN",
            amount: body.amount,
            status: "pending",
          };
          if (state.loseResponse) throw new Error("Lost acknowledgement");
          return { status: true, data: state.evidence };
        }
        assert.fail(`Unexpected gateway path ${path}`);
      };
      const request = async () => ({
        grant: await grant(payment),
        amount: 10150,
        domain: "test",
        kind,
      });
      return { order, payment, charge, state, gateway, request };
    };
    await t.test(
      "primary refund authorization blocks fulfilment and only verified processing closes the order",
      async () => {
        const f = await fixture("primary", "primary");
        const receipt = await Receipt.create({
          order: f.order._id,
          payment: f.payment._id,
          snapshot: { fixture: true },
        });
        await authorizeRefund(ctx, f.payment._id, await f.request(), f.gateway);
        let order = await Order.findById(f.order._id);
        assert.equal(order.status, "confirmed");
        assert.equal(order.paymentStatus, "paid");
        assert.equal(order.paymentReviewRequired, true);
        assert.equal(order.refunds[0].state, "pending");
        const reference = `NRJ-RF-${f.payment._id}`;
        assert.equal(await findRefundConfirmation(order._id, customer._id, reference), null);
        await assert.rejects(
          applyRefundEvidence(f.payment._id, {
            ...f.state.evidence,
            amount: 1,
            status: "processed",
          }),
          { status: 409 },
        );
        f.state.evidence.status = "processed";
        await Promise.all([
          refreshRefund(f.payment._id, f.gateway),
          refreshRefund(f.payment._id, f.gateway),
        ]);
        await applyGatewayResult(f.payment._id, f.charge);
        order = await Order.findById(f.order._id);
        assert.equal(order.status, "refunded");
        assert.equal(order.paymentStatus, "refunded");
        assert.equal(order.paymentReviewRequired, false);
        assert.equal(order.stockRestoredAt, null);
        assert.equal(order.refunds.length, 1);
        assert.equal(order.refunds[0].state, "processed");
        const confirmation = await findRefundConfirmation(order._id, customer._id, reference);
        assert.equal(confirmation.amount, 10150);
        assert.equal(confirmation.domain, "test");
        assert.equal(confirmation.reference, reference);
        assert.equal(await findRefundConfirmation(order._id, admin._id, reference), null);
        assert.equal(await findRefundConfirmation(order._id, owner._id, reference), null);
        assert.equal((await Payment.findById(f.payment._id)).status, "refunded");
        assert.deepEqual((await Receipt.findById(receipt._id)).snapshot, { fixture: true });
        assert.equal(
          await Notification.countDocuments({
            eventKey: `refund:NRJ-RF-${f.payment._id}:processed`,
          }),
          1,
        );
        assert.equal(
          await Outbox.countDocuments({
            eventKey: `email:refund:NRJ-RF-${f.payment._id}:processed`,
          }),
          1,
        );
        assert.equal(
          await Activity.countDocuments({
            entityId: order._id,
            action: "payment.refund_processed",
          }),
          1,
        );
      },
    );
    await t.test("duplicate refund preserves the original order and paid reference", async () => {
      const f = await fixture("duplicate", "duplicate");
      f.state.loseResponse = true;
      await authorizeRefund(ctx, f.payment._id, await f.request(), f.gateway);
      f.state.evidence.status = "processed";
      await refreshRefund(f.payment._id, f.gateway);
      const order = await Order.findById(f.order._id);
      assert.equal(order.status, "confirmed");
      assert.equal(order.paymentStatus, "paid");
      assert.equal(order.paymentRef, f.order.paymentRef);
      assert.equal(order.paymentReviewRequired, false);
      assert.equal(order.stockRestoredAt, null);
    });
    await t.test("unsubmitted late refund can resume using the exact same reference", async () => {
      const f = await fixture("late", "late");
      f.state.missCreate = true;
      await assert.rejects(authorizeRefund(ctx, f.payment._id, await f.request(), f.gateway), {
        status: 503,
      });
      assert.equal((await Payment.findById(f.payment._id)).refund.state, "authorized");
      f.state.missCreate = false;
      await authorizeRefund(ctx, f.payment._id, await f.request(), f.gateway);
      assert.equal(
        new Set(
          f.state.calls.filter((call) => call.method === "POST").map((call) => call.body.reference),
        ).size,
        1,
      );
      f.state.evidence.status = "processed";
      await refreshRefund(f.payment._id, f.gateway);
      const order = await Order.findById(f.order._id);
      assert.equal(order.status, "cancelled");
      assert.equal(order.paymentStatus, "refunded");
      assert.equal(order.stockRestoredAt.getTime(), f.order.stockRestoredAt.getTime());
      assert.equal(order.paymentReviewRequired, false);
    });
    await t.test(
      "wrong actor, missing grant, stale amount and pre-existing refund cannot initiate funds movement",
      async () => {
        const f = await fixture("denied", "primary");
        const request = await f.request();
        await assert.rejects(
          authorizeRefund({ user: admin, sid: "admin-session" }, f.payment._id, request, f.gateway),
          { status: 403 },
        );
        await assert.rejects(
          authorizeRefund(ctx, f.payment._id, { ...request, amount: 1 }, f.gateway),
          { status: 409 },
        );
        await assert.rejects(
          authorizeRefund(
            ctx,
            f.payment._id,
            { ...request, grant: new mongoose.Types.ObjectId() },
            f.gateway,
          ),
          { status: 403 },
        );
        f.state.evidence = { id: 999 };
        await assert.rejects(authorizeRefund(ctx, f.payment._id, request, f.gateway), {
          status: 409,
        });
        assert.equal(f.state.calls.filter((call) => call.method === "POST").length, 0);
        assert.equal((await Payment.findById(f.payment._id)).refund, undefined);
      },
    );
    await t.test(
      "failed refunds remain blocked; an external refund cannot be cleared by a stale charge event",
      async () => {
        const f = await fixture("failed", "primary");
        await authorizeRefund(ctx, f.payment._id, await f.request(), f.gateway);
        f.state.evidence.status = "failed";
        await refreshRefund(f.payment._id, f.gateway);
        await applyGatewayResult(f.payment._id, f.charge);
        assert.equal((await Order.findById(f.order._id)).paymentReviewRequired, true);
        assert.equal((await Payment.findById(f.payment._id)).refund.state, "failed");
        const external = await fixture("external", "primary");
        await flagExternalRefund(external.payment._id);
        await applyGatewayResult(external.payment._id, external.charge);
        assert.equal((await Order.findById(external.order._id)).paymentReviewRequired, true);
      },
    );
    await t.test(
      "expired unknown charge enters review without stock release, then verified unpaid clears review",
      async () => {
        const f = await fixture("unknown", "primary");
        await Order.updateOne(
          { _id: f.order._id },
          {
            $set: {
              status: "pending",
              paymentStatus: "pending",
              paymentExpiresAt: new Date(Date.now() - 31 * 60_000),
            },
            $unset: { paymentRef: 1 },
          },
        );
        await Payment.updateOne({ _id: f.payment._id }, { $set: { status: "pending" } });
        await escalateExpiredPayment(f.order._id);
        assert.equal(
          (await Payment.findById(f.payment._id)).reviewReason,
          "gateway_outcome_unresolved",
        );
        assert.equal((await Order.findById(f.order._id)).stockRestoredAt, null);
        await applyGatewayResult(f.payment._id, { ...f.charge, status: "abandoned" });
        assert.equal((await Payment.findById(f.payment._id)).status, "abandoned");
        assert.equal((await Order.findById(f.order._id)).paymentReviewRequired, false);
      },
    );
  } finally {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
