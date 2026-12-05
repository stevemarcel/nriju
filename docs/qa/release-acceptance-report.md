# Nriju release acceptance report

Last updated: 2026-12-05

## Status definitions

- `PASS`: Executed successfully with recorded evidence.
- `PARTIAL`: The executed scope passed, but listed scenarios remain outstanding.
- `BLOCKED`: Cannot be executed safely or completely until an operator or external prerequisite is available.

## Automated and infrastructure gates

| Gate                                          | Status | Evidence or blocker                                                                                                                                                        |
| --------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Isolated MongoDB 8.2.6 replica-set lifecycle  | PASS   | The browser result confirms loopback replica startup, exact disposable database deletion and replica shutdown.                                                             |
| Backend, Vite and Chromium lifecycle          | PASS   | Runner-owned services and browser processes stopped, temporary data was removed and allocated ports were released without cleanup errors.                                  |
| Deterministic synthetic fixtures              | PASS   | Six users, three products, inventory, pickup, settings, coupon, two orders, payments, review reminder and immutable receipt existed only in the disposable database.       |
| Desktop, tablet and mobile browser acceptance | PASS   | `npm run test:browser` passed 17/17 cases in `artifacts/browser-acceptance/2026-12-04T13-35-01-202Z-f1ff0c22/`.                                                            |
| Browser diagnostic collectors                 | PASS   | Controlled console, page, request and HTTP probes were detected; ordinary cases had no unexpected diagnostic failures or external requests.                                |
| Public tunnel isolation                       | PASS   | Browser acceptance used ephemeral localhost only and did not change or use the existing port 5173 Dev Tunnel.                                                              |
| External tunnel access restrictions           | PASS   | An unauthenticated request to the existing HTTPS Dev Tunnel returned HTTP 401. Synthetic privileged fixtures were not exposed through it.                                  |
| Wishlist synchronization hardening            | PASS   | Focused tests cover unscoped legacy storage, owner-scoped retry, account switching, logout during synchronization and mutation, failed synchronization and stale rollback. |
| Acceptance rate-limit isolation               | PASS   | Focused tests prove the acceptance flag cannot relax production limits and requires test mode, a runner ID and a runner-shaped disposable database name.                   |
| Formatting                                    | PASS   | Final `npm run format` completed successfully.                                                                                                                             |
| Cleanup, syntax and structural lint           | PASS   | Final `npm run cleanup:check` completed successfully.                                                                                                                      |
| Unit suite                                    | PASS   | 106 passed, 2 expected opt-in PDF tests skipped, 0 failed.                                                                                                                 |
| Integration suite                             | PASS   | Six suites passed with 52 reported tests and disposable replica-set cleanup.                                                                                               |
| Client production build                       | PASS   | The final Vite production build completed successfully.                                                                                                                    |
| Receipt and refund Chromium PDF generation    | PASS   | Opt-in validation passed 7/7 tests, including genuine Chromium receipt and refund-confirmation PDFs.                                                                       |
| Root and client dependency audits             | PASS   | The prior read-only registry audits reported 0 known vulnerabilities in both locked dependency trees; this correction did not change dependencies or lockfiles.            |

## Browser and workflow acceptance matrix

| Area                | Status  | Executed evidence                                                                                                                                                                        | Outstanding scope                                                                                                                    |
| ------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Shared UI           | PASS    | Desktop/tablet/mobile storefront navigation, anonymous redirect, keyboard Escape modal dismissal, empty state and diagnostic collectors passed.                                          | Broader manual assistive-technology and production-host visual review remains part of the production gate.                           |
| Accounts            | PARTIAL | Customer login, anonymous rejection, logout/session boundary, profile persistence and address creation/reload passed.                                                                    | Registration email, verification/resend, password reset, email change, avatar-provider flow and Google OAuth remain external.        |
| Storefront          | PASS    | Product filtering, sold-out presentation, public cost redaction, guest cart merge, owner-scoped wishlist, cross-account isolation and coupon application passed.                         | None in the current practical browser scope.                                                                                         |
| Checkout            | PASS    | All five supported fulfilment/payment combinations created valid orders; quote redaction and same-key recovery passed without duplicate orders.                                          | Paystack-hosted continuation is recorded under provider acceptance.                                                                  |
| Payments            | PARTIAL | Policy suites cover success, pending, failure, late, duplicate and signed webhook behavior. A real Paystack test charge was completed and verified for amount, currency and test domain. | Direct signed delivery to the application webhook is blocked because the preserved tunnel targets the non-disposable development DB. |
| Inventory           | PASS    | Browser checkout reserved stock; the Admin UI adjustment, movement-history and stale-update rejection paths passed.                                                                      | None in the current practical browser scope.                                                                                         |
| Staff               | PARTIAL | Admin/Super Admin boundaries, fresh authenticator enrollment, enrolled gate, courier/pickup workspaces and cross-role rejection passed.                                                  | Account-recovery separation and security-hold behavior still require controlled operator accounts.                                   |
| Handoff             | PASS    | Readiness, dispatch, invalid/expired code rejection, reissue, prepaid delivery, offline collection, reconciliation and final pickup completion passed.                                   | None in the current practical browser scope.                                                                                         |
| Customer follow-up  | PARTIAL | Review eligibility, submit/reject/resubmit/approve, reminder dismissal, notification preferences and newsletter subscription passed.                                                     | Newsletter unsubscribe still needs a controlled delivered message and inbox link.                                                    |
| Email and media     | PARTIAL | Brevo authenticated and delivered the controlled message to the verified inbox; Cloudinary upload, crop delivery and deletion passed with no disposable assets left.                     | Verification/reset/unsubscribe link-expiry checks and Google OAuth remain outstanding.                                               |
| Financial documents | PARTIAL | Owner-only receipt HTML/PDF, test label, reference and cross-account denial passed. Paystack reports the full NGN 100.00 test refund as `processed`.                                     | Reconcile a provider refund to application refund documents after a disposable HTTPS callback target is available.                   |

## Confirmed corrections

### Wishlist synchronization

The wishlist client now discards legacy unscoped storage instead of assigning it to the next account. Guest data is claimed into owner-scoped pending storage before synchronization, retained for a same-owner retry after failure and never reused by another account. Synchronization and optimistic server mutations carry account/session ownership guards. Ordered mutation projection prevents an older failed toggle or clear from rolling back later successful work, and logout invalidates pending responses.

Seven focused regression tests cover legacy migration, synchronization failure and retry, account switching, logout during synchronization, logout during an optimistic request, failed-toggle rollback and failed-clear rollback with later work.

### Acceptance rate limits

`NRIJU_BROWSER_ACCEPTANCE=1` can relax limits only when `NODE_ENV=test`, a valid acceptance run identifier is present and `MONGO_DB_NAME` matches the runner-owned disposable browser database pattern. Production retains the normal authentication and API ceilings even if the flag is accidentally configured. Two focused regression tests cover the production and disposable-test boundaries.

## External-service verification

| Provider or gate                         | Status  | Actual result or blocker                                                                                                                                                    |
| ---------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Paystack credential and account access   | PASS    | Test-mode public/secret configuration was present without exposing values; authenticated balance access returned HTTP 200.                                                  |
| Paystack hosted test payment             | PASS    | A controlled hosted test-card payment completed. Provider verification returned test domain, matching amount and matching NGN currency.                                     |
| Paystack refund                          | PASS    | Paystack accepted the full NGN 100.00 refund. The final read-only provider lookup found the controlled reference with status `processed`.                                   |
| Paystack signed application webhook      | BLOCKED | The only configured HTTPS callback reaches the preserved development server/database. Pointing a real webhook there would violate the disposable-data boundary.             |
| Brevo transactional delivery             | PASS    | Account and verified-sender checks returned HTTP 200, provider events reported `requests` and `delivered`, and the operator confirmed the message in the controlled inbox.  |
| Cloudinary upload, crop and deletion     | PASS    | A disposable data-URI image uploaded, its crop transformation returned HTTP 200, deletion returned `ok` and a tagged follow-up found zero remaining disposable assets.      |
| Google OAuth authentication and callback | BLOCKED | Credentials are configured and the HTTPS tunnel is access-restricted, but its callback reaches the preserved development database rather than the disposable acceptance DB. |
| Existing HTTPS Dev Tunnel                | PASS    | The tunnel configuration was preserved unchanged; unauthenticated access returned HTTP 401.                                                                                 |

No environment file was changed, no production transaction was initiated and no production checkout was opened.

## Production blockers

| Gate                                                         | Status  | Blocker                                                                                                                   |
| ------------------------------------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------- |
| Paystack webhook and application refund reconciliation       | BLOCKED | Needs a disposable HTTPS callback target; the provider-side test refund itself is processed.                              |
| Brevo link behavior                                          | BLOCKED | Delivery is confirmed; verification/reset/unsubscribe link and expiry behavior still need controlled workflow messages.   |
| Google OAuth callback                                        | BLOCKED | Needs a callback endpoint connected to an isolated acceptance database and an operator-controlled Google account.         |
| Hosting runtime, reverse proxy and Chromium sandbox          | BLOCKED | Deployment target has not been selected and tested.                                                                       |
| Production replica permissions, indexes, backup and rollback | BLOCKED | Must be verified against the selected production environment without destructive seeds.                                   |
| Production account and business-data approval                | BLOCKED | Unique Super Admin, staff recovery, prices, delivery areas, pickup agreements and support details need operator approval. |
| Approval to open production checkout                         | BLOCKED | Requires operator acceptance of every outstanding provider and production gate.                                           |
