# Administrator security and public cost isolation

## Scope

- The unique partial `unique_super_admin` index covers every `superAdmin` account, active or inactive. Server startup awaits index creation. No account is automatically promoted, deleted or demoted.
- The ordinary Admin API cannot create a Super Admin or demote, deactivate or unverify the existing Super Admin. A Super Admin can still edit their ordinary profile fields and use the existing verified identity workflows.
- Regular Admins can manage customer, courier and pickup staff profiles, but cannot modify administrator accounts or grant Admin privileges. Only the Super Admin can grant or revoke Admin privileges. Administrators retain access to their own account profile through the ordinary account API.
- Administrator user and avatar mutations revalidate the actor inside a MongoDB transaction, writing the existing verification serial to conflict with concurrent revocation. Cloudinary operations remain outside the transaction. Existing activity logging and authenticator enrolment rules remain in place.
- Public product list, featured products and product detail use a separate projection and serializer. Cart and wishlist responses expose the same public fields. Payment initialization, verification and status checks use the existing public order serializer. Authorized Admin costing, inventory and order details remain available.

## Installation preflight

Back up the target database. Inspect the `users` collection with the filter `{ "role": "superAdmin" }`. A provisioned environment should have exactly one active, verified Super Admin. The application permits zero in an unprovisioned database and logs an operator warning; there is no automatic provisioning or transfer endpoint. If duplicate Super Admin records already exist, resolve the identity conflict through an authorized operator before restarting with this update. Do not reseed or delete user records to resolve an index error.

The database must support MongoDB transactions and allow index creation. Existing deployments should use a replica set or Atlas. The startup index is an additive database change. No user or order documents are migrated by the index creation. Removing a source patch does not automatically remove a database index.

## Validation

Run from the repository root:

```powershell
npm run format:check
npm run cleanup:check
npm run test:unit
npm run build --prefix client
```

If formatting is needed, run `npm run format` after the patch is applied and then repeat the checks.

The opt-in HTTP and database integration suite creates and drops a randomly named test database. Use an isolated disposable replica set and a credential scoped to testing, never the live application URI:

```powershell
$env:ADMIN_SECURITY_TEST_MONGO_URI = "<disposable replica-set connection URI>"
node --test Backend/tests/adminSecurityIntegration.test.js
Remove-Item Env:ADMIN_SECURITY_TEST_MONGO_URI
```

It tests concurrent attempts to create a Super Admin, protected profile and role mutations, stale administrator authority, product/cart/wishlist cost isolation and public payment/order responses. It does not make live payments or send live emails. It is excluded from the default unit test command.

After successful startup, verify that the `unique_super_admin` index exists and that the sole Super Admin can still sign in and use the authenticator. Verify ordinary Admin read-only controls, customer checkout and Admin inventory costs in the browser. Do not use live money for testing.

## Boundaries

The index enforces at most one Super Admin, not the existence of a Super Admin. The API prevents removal of the sole role; privileged direct database writes, destructive seed scripts, operator provisioning, transfer and disaster recovery remain separate administrative responsibilities. This update does not implement checkout idempotency, refunds, order-number generation or broader staff reassignment policies.
