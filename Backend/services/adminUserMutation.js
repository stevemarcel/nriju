import mongoose from "mongoose";
import User from "../models/User.js";
import { fail, identityFilter } from "../utils/authSecurity.js";
import { assertCanManageUser } from "../utils/adminUserPolicy.js";

// Serialize administrator mutations against concurrent revocation or role changes.
export const withAuthorizedUserMutation = async (actor, targetId, work) => {
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const locked = await User.updateOne(
        {
          ...identityFilter(actor),
          role: actor.role,
          isVerified: true,
          staffAuthenticatorReady: true,
        },
        { $inc: { staffVerificationSerial: 1 } },
        { session, timestamps: false },
      );
      if (locked.modifiedCount !== 1) fail(403, "Administrator access changed. Sign in again.");

      const user = await User.findById(targetId)
        .select("-password +passwordConfigured")
        .session(session);
      if (!user) fail(404, "User not found.");
      assertCanManageUser(actor, user);
      result = await work(user, session);
    });
    return result;
  } finally {
    await session.endSession();
  }
};
