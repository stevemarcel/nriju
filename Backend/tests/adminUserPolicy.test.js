import test from "node:test";
import assert from "node:assert/strict";
import { assertCanManageUser, assertUserUpdateAllowed } from "../utils/adminUserPolicy.js";

const superAdmin = { role: "superAdmin", isActive: true, isVerified: true };
const admin = { role: "admin", isActive: true, isVerified: true };
const customer = { role: "customer", isActive: true, isVerified: true };
const forbidden = { status: 403 };
const conflict = { status: 409 };

test("ordinary admin cannot alter administrator profiles or avatars", () => {
  for (const target of [admin, superAdmin]) {
    assert.throws(() => assertCanManageUser(admin, target), forbidden);
    assert.throws(() => assertUserUpdateAllowed(admin, target, { name: "New" }), forbidden);
    assert.throws(() => assertUserUpdateAllowed(admin, target, { isActive: false }), forbidden);
  }
  assert.throws(() => assertCanManageUser(customer, customer), forbidden);
});

test("only the Super Admin can grant or revoke Admin privileges", () => {
  assert.throws(() => assertUserUpdateAllowed(admin, customer, { role: "admin" }), forbidden);
  assert.doesNotThrow(() => assertUserUpdateAllowed(superAdmin, customer, { role: "admin" }));
  assert.doesNotThrow(() => assertUserUpdateAllowed(superAdmin, admin, { role: "customer" }));
  assert.doesNotThrow(() => assertUserUpdateAllowed(admin, customer, { role: "courier" }));
  assert.doesNotThrow(() => assertUserUpdateAllowed(admin, customer, { isActive: false }));
});

test("neither administrator role can provision another Super Admin through user management", () => {
  for (const actor of [admin, superAdmin]) {
    assert.throws(
      () => assertUserUpdateAllowed(actor, customer, { role: "superAdmin" }),
      forbidden,
    );
  }
  assert.throws(
    () => assertUserUpdateAllowed(superAdmin, admin, { role: "superAdmin" }),
    forbidden,
  );
});

test("the existing Super Admin cannot be demoted, deactivated or unverified", () => {
  for (const role of ["admin", "customer", "courier", "pickupStaff"]) {
    assert.throws(() => assertUserUpdateAllowed(superAdmin, superAdmin, { role }), conflict);
  }
  for (const updates of [
    { isActive: false },
    { isVerified: false },
    { role: "admin", isActive: true },
  ]) {
    assert.throws(() => assertUserUpdateAllowed(superAdmin, superAdmin, updates), conflict);
  }
  assert.doesNotThrow(() =>
    assertUserUpdateAllowed(superAdmin, superAdmin, {
      name: "Updated profile",
      role: "superAdmin",
      isActive: true,
      isVerified: true,
    }),
  );
});
