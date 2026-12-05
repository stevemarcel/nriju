# Release QA checklist

Use a disposable application database, isolated provider test credentials and synthetic users. Do not run the development seed, live payment, live refund or migration against production for QA. Completion of source cleanup does not establish release readiness.

## Automated gate

- Install clean dependencies from both lockfiles. Before running root `npm ci`, back up any cached MongoDB 8.2.6 binary under `node_modules/.cache/mongodb-memory-server`, because a clean install removes `node_modules`. On Windows, `npm ci --ignore-scripts` avoids the MongoMemoryServer postinstall download; restore the cached binary before running the integration command. Run `npm ci --prefix client` normally. See [disposable database setup](phase-2-validation.md).
- Run the complete validation sequence from the repository root:

```powershell
npm run format
npm run cleanup:check
npm run test:unit
npm run test:integration
npm run build --prefix client
```

- Expected baseline: 106 passing unit tests, 2 opt-in PDF tests skipped, six integration suites with 52 passing reported tests, and a successful production build. Investigate warnings or test-count changes; do not suppress failing tests.
- Perform the opt-in Chromium receipt and refund PDF tests in [phase-2-validation.md](phase-2-validation.md). Record results for the target hosting environment too.
- Review dependency audit results separately with registry access (`npm audit` at root and `npm audit --prefix client`). Do not blindly apply `npm audit fix --force`.

## Browser and workflow acceptance

Record pass/fail, tested device or viewport, test case, and evidence for each item. These checks are not considered passed solely from the automated suites.

| Area                | Acceptance checks                                                                                                                                  |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared UI           | Desktop/mobile navigation, focus and keyboard operation, dropdowns, modal dismissal, loading/empty/error states, console errors                    |
| Accounts            | Registration, verification/resend, password reset, Google OAuth, email change, session revocation, profile/avatar/address changes                  |
| Storefront          | Product filters, public costs redacted, cart/wishlist account isolation, guest merge, unavailable products, coupon validity                        |
| Checkout            | Five allowed payment/fulfilment combinations; service areas, stock and daily limits; retry, interrupted requests and same-key recovery             |
| Payments            | Paystack test success, failed/pending/late/duplicate payments, signed webhook, owner-only receipts and verified refunds                            |
| Inventory           | FIFO reservations, cancellation restore, counts and movement history, stale update rejection                                                       |
| Staff               | Admin/Super Admin role boundaries, authenticator enrollment/verification, recovery separation and security hold, courier assignments, pickup scope |
| Handoff             | Readiness, dispatch, invalid and expired codes, reissue, offline collection, reconciliation and final completion                                   |
| Customer follow-up  | Review eligibility/moderation/resubmission, reminders and dismissal, notification preferences, newsletter subscription/unsubscribe                 |
| Email and media     | Verified sender, real delivery to a controlled test inbox, correct links and expiry, Cloudinary uploads/crops/deletion, asset paths                |
| Financial documents | Receipt/refund HTML and actual PDF generation, test-mode labels, amount and reference correctness, access denial for another account               |

## Production gate

- Choose the deployment host and verify Node.js, HTTPS origin, reverse proxy, MongoDB replica-set permissions, Chromium sandbox and worker uptime.
- Verify backup and rollback procedures, index readiness, unique Super Admin, staff enrollment, stable secrets and provider credentials. Never publish seed account credentials or run destructive seeds to provision production.
- Confirm product prices, cost data, delivery areas, pickup-location agreements, business policy and support contact details with the operator.
- Confirm provider webhook and callback configuration, test provider acceptance and document outstanding refund, reconciliation and accounting limitations described in [phase-2-validation.md](phase-2-validation.md).
- Keep production checkout closed until the operator approves the gates. Record deployment version and results; a rollback must preserve committed orders, payment and inventory history.

## Maintenance assets and scripts

Public static assets may be linked externally or selected through stored database settings. Keep unreferenced logo variants, fallback images, favicon files, migration/seed tools and historic fixtures unless their runtime and operational use has been ruled out. Run standalone scripts only after inspecting their target database, arguments and side effects. `seedPickupLocations.js` overwrites editable fields on matching location codes; `runSeed.js` deletes multiple collections. Neither is a routine production startup command.
