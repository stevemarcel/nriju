import { fail } from "./authSecurity.js";

// The sole Super Admin is provisioned outside the ordinary admin mutation API.
export const assertCanManageUser = (actor, target) => {
  if (!["admin", "superAdmin"].includes(actor?.role)) fail(403, "Administrator access required.");
  if (["admin", "superAdmin"].includes(target.role) && actor.role !== "superAdmin")
    fail(403, "Only the Super Admin can modify administrator accounts.");
};

export const assertUserUpdateAllowed = (actor, target, updates) => {
  assertCanManageUser(actor, target);
  if (target.role === "superAdmin") {
    if (updates.role !== undefined && updates.role !== "superAdmin")
      fail(409, "The sole Super Admin cannot be demoted through user management.");
    if (updates.isActive === false || updates.isVerified === false)
      fail(409, "The sole Super Admin must remain active and email verified.");
  } else if (updates.role === "superAdmin") {
    fail(403, "Super Admin provisioning is not available through user management.");
  }
  if (updates.role === "admin" && target.role !== "admin" && actor.role !== "superAdmin")
    fail(403, "Only the Super Admin can grant Admin privileges.");
};
