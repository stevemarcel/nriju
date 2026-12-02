// Optional integration suite. Uses a unique temporary database; never sends email.
// Run only with a disposable transaction-capable MongoDB deployment.
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
const uri = process.env.RECOVERY_TEST_MONGO_URI;
test(
  "account recovery MongoDB transaction, security hold and staff step-up",
  { skip: !uri },
  async (t) => {
    const { default: mongoose } = await import("mongoose");
    const { default: User } = await import("../models/User.js");
    const { default: Recovery } = await import("../models/AccountRecoveryRequest.js");
    const { default: Audit } = await import("../models/AccountRecoveryAudit.js");
    const { default: Limit } = await import("../models/AccountRecoveryLimit.js");
    const { default: Outbox } = await import("../models/EmailOutbox.js");
    const { default: ResetToken } = await import("../models/PasswordResetToken.js");
    const { default: VerifyToken } = await import("../models/EmailVerificationToken.js");
    const { default: EmailChange } = await import("../models/EmailChangeRequest.js");
    const { processAccountRecoveries, transaction } =
      await import("../services/accountRecoveryService.js");
    const { consumeFactor, consumeStaffGrant, currentStaff } =
      await import("../services/staffAuthenticatorService.js");
    const { encryptSeed, recoveryHash, newRecoveryCodes } =
      await import("../utils/staffAuthenticatorCrypto.js");
    const { default: Challenge } = await import("../models/StaffVerification.js");
    const { default: StaffAudit } = await import("../models/StaffAuthenticatorAudit.js");
    const { default: ActivityLog } = await import("../models/ActivityLog.js");
    const { totpAt } = await import("../utils/accountRecoveryPolicy.js");
    const { issueSecret } = await import("../utils/authSecurity.js");
    const dbName = `nriju_recovery_test_${randomBytes(8).toString("hex")}`;
    process.env.ACCOUNT_RECOVERY_ENABLED = "true";
    process.env.BREVO_API_KEY = "integration-test-not-a-real-key";
    process.env.CLIENT_URL = "http://localhost:5173";
    process.env.SALT = "4";
    process.env.STAFF_AUTHENTICATOR_ENCRYPTION_KEY = randomBytes(32).toString("hex");
    await mongoose.connect(uri, { dbName });
    try {
      // * Models to initialize.
      const modelsToInitialize = [
        User,
        Recovery,
        Audit,
        Limit,
        Outbox,
        ResetToken,
        VerifyToken,
        EmailChange,
        Challenge,
        StaffAudit,
        ActivityLog,
      ];
      await Promise.all(modelsToInitialize.map((model) => model.init()));
      const password = "integration-test-password";
      const makeUser = (email, role = "customer", extra = {}) =>
        User.create({ email, role, name: email, password, isVerified: true, ...extra });
      const reviewer = await makeUser("reviewer@example.test", "admin");
      const approver = await makeUser("approver@example.test", "superAdmin");
      const recordFor = async (name, status, overrides = {}) => {
        const user = await makeUser(`${name}@example.test`, "customer", {
          googleId: `google-${name}`,
        });
        const now = Date.now();
        const record = await Recovery.create({
          reference: `NRJ-TEST-${name}`,
          oldEmail: user.email,
          newEmail: `${name}-new@example.test`,
          name,
          reason: "Integration test recovery",
          status,
          trackingHash: issueSecret().hash,
          verifyUntil: new Date(now + 60000),
          verifiedAt: new Date(now - 1000),
          expiresAt: new Date(now + 7 * 86400000),
          purgeAt: new Date(now + 90 * 86400000),
          user: user._id,
          sessionVersion: 0,
          proofMethod: "password",
          proofAt: new Date(now - 1000),
          reviewer: reviewer._id,
          approver: approver._id,
          holdHours: 48,
          noticeSentAt: new Date(now - 49 * 3600000),
          holdUntil: new Date(now - 1000),
          ...overrides,
        });
        return { user, record };
      };
      await t.test("warning must be accepted before the hold starts", async () => {
        const { record } = await recordFor("warning", "awaiting_notice", {
          noticeKey: "test-warning",
          noticeSentAt: null,
          holdUntil: null,
        });
        const email = await Outbox.create({
          eventKey: "test-warning",
          to: record.oldEmail,
          subject: "Test only",
          html: "Test only",
          status: "failed",
        });
        await processAccountRecoveries();
        assert.equal((await Recovery.findById(record._id)).status, "awaiting_notice");
        email.status = "sent";
        email.sentAt = new Date();
        await email.save();
        await processAccountRecoveries();
        const updated = await Recovery.findById(record._id);
        assert.equal(updated.status, "security_hold");
        assert.ok(updated.holdUntil.getTime() - updated.noticeSentAt.getTime() >= 48 * 3600000);
        assert.equal(
          await ActivityLog.countDocuments({
            entityId: record._id,
            action: "recovery.hold_started",
            actorRole: "system",
          }),
          1,
        );
      });
      await t.test(
        "completion preserves user ID, revokes password, Google, sessions and tokens, queues notices",
        async () => {
          const { record, user } = await recordFor("complete", "security_hold");
          const fields = {
            user: user._id,
            email: user.email,
            sessionVersion: 0,
            expiresAt: new Date(Date.now() + 60000),
          };
          await ResetToken.create({ ...fields, token: issueSecret().hash });
          await VerifyToken.create({ ...fields, token: issueSecret().hash });
          await EmailChange.create({
            user: user._id,
            oldEmail: user.email,
            newEmail: "other@example.test",
            sessionVersion: 0,
            oldTokenHash: issueSecret().hash,
            newTokenHash: issueSecret().hash,
            expiresAt: fields.expiresAt,
          });
          await processAccountRecoveries();
          const updated = await User.findById(user._id).select("+password");
          assert.equal(updated.email, record.newEmail);
          assert.equal(updated.sessionVersion, 1);
          assert.equal(updated.googleId, undefined);
          assert.equal(await updated.matchPassword(password), false);
          assert.equal(await ResetToken.countDocuments({ user: user._id }), 0);
          assert.equal(await VerifyToken.countDocuments({ user: user._id }), 0);
          assert.equal(await EmailChange.countDocuments({ user: user._id }), 0);
          assert.equal((await Recovery.findById(record._id)).status, "completed");
          assert.equal(await Outbox.countDocuments({ user: user._id }), 2);
          assert.equal(await Audit.countDocuments({ request: record._id, action: "completed" }), 1);
          await processAccountRecoveries();
          assert.equal(await Outbox.countDocuments({ user: user._id }), 2);
          assert.equal(
            await ActivityLog.countDocuments({
              entityId: record._id,
              action: "recovery.completed",
              actorRole: "system",
            }),
            1,
          );
        },
      );
      await t.test("permanent warning delivery failure cannot start a security hold", async () => {
        const { record } = await recordFor("warning-failed", "awaiting_notice", {
          noticeKey: "test-warning-failed",
          noticeSentAt: null,
          holdUntil: null,
        });
        await Outbox.create({
          eventKey: record.noticeKey,
          to: record.oldEmail,
          subject: "Fixture",
          html: "Fixture",
          status: "permanent_failure",
          attempts: 8,
        });
        await processAccountRecoveries();
        const updated = await Recovery.findById(record._id);
        assert.equal(updated.status, "cancelled");
        assert.equal(updated.holdUntil, null);
        assert.ok(await Audit.exists({ request: record._id, action: "warning_delivery_failed" }));
      });
      await t.test("disputed and stale-version requests cannot change email", async () => {
        const disputed = await recordFor("disputed", "disputed");
        const stale = await recordFor("stale", "security_hold");
        await User.updateOne({ _id: stale.user._id }, { $inc: { sessionVersion: 1 } });
        await processAccountRecoveries();
        assert.equal((await User.findById(disputed.user._id)).email, disputed.user.email);
        assert.equal((await Recovery.findById(disputed.record._id)).status, "disputed");
        assert.equal((await User.findById(stale.user._id)).email, stale.user.email);
        assert.equal((await Recovery.findById(stale.record._id)).status, "rejected");
      });
      await t.test("a new address claimed during the hold cannot be overwritten", async () => {
        const { record, user } = await recordFor("duplicate", "security_hold");
        await makeUser(record.newEmail);
        await processAccountRecoveries();
        assert.equal((await Recovery.findById(record._id)).status, "rejected");
        assert.equal((await User.findById(user._id)).email, user.email);
      });
      await t.test("staff authenticator replay, scoped grants and recovery codes", async () => {
        const hex = randomBytes(20).toString("hex"),
          codes = newRecoveryCodes();
        await User.updateOne(
          { _id: reviewer._id },
          {
            $set: {
              staffAuthenticatorReady: true,
              staffAuthenticator: {
                encryptedSecret: encryptSeed(hex, reviewer._id),
                lastStep: -1,
                recoveryHashes: codes.map((c) => recoveryHash(c, reviewer._id)),
              },
            },
          },
        );
        const ctx = { user: reviewer, sid: "test-session" },
          resource = String(reviewer._id);
        const code = totpAt(hex, Math.floor(Date.now() / 30000));
        const factor = (value, allowRecovery = false) =>
          transaction(async (session) =>
            consumeFactor(await currentStaff(ctx, session), value, { allowRecovery, session }),
          );
        assert.equal(await factor(code), "totp");
        await assert.rejects(factor(code), /already used/);
        await assert.rejects(factor(codes[0]), /Invalid or expired/);
        assert.equal(await factor(codes[0], true), "recovery");
        assert.equal(
          await ActivityLog.countDocuments({
            user: reviewer._id,
            action: "staff.emergency_code_used",
            actorRole: "admin",
          }),
          1,
        );
        await assert.rejects(factor(codes[0], true), /Invalid or expired/);
        const grant = await Challenge.create({
          user: reviewer._id,
          kind: "step",
          sid: ctx.sid,
          version: 0,
          purpose: "recovery:recommend",
          resource,
          primaryAt: new Date(),
          factorAt: new Date(),
          factorMethod: "totp",
          expiresAt: new Date(Date.now() + 60000),
        });
        const consume = (context, purpose = "recovery:recommend", target = resource) =>
          transaction((session) => consumeStaffGrant(context, grant._id, purpose, target, session));
        await assert.rejects(
          consume({ ...ctx, sid: "different-session" }),
          /expired or was already used/,
        );
        await assert.rejects(consume(ctx, "recovery:approve"), /expired or was already used/);
        await assert.rejects(
          consume(ctx, "recovery:recommend", "different-resource"),
          /expired or was already used/,
        );
        await consume(ctx);
        await assert.rejects(consume(ctx), /expired or was already used/);
        await User.updateOne(
          { _id: reviewer._id },
          {
            $set: { role: "customer", staffAuthenticatorReady: false, staffAuthenticator: null },
            $inc: { sessionVersion: 1 },
          },
        );
        await assert.rejects(currentStaff(ctx), /identity changed/);
      });
    } finally {
      if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
