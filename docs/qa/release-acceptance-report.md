# Nriju release acceptance report

Last updated: 2026-12-04

## Status definitions

- `PASS`: Executed successfully with recorded evidence.
- `PARTIAL`: The executed scope passed, but listed scenarios remain outstanding.
- `BLOCKED`: Cannot be executed safely or completely until an operator or external prerequisite is available.

## Automated and infrastructure gates

| Gate                                          | Status  | Evidence or blocker                                                                                                                               |
| --------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Isolated MongoDB 8.2.6 replica-set lifecycle  | PASS    | Final browser result confirms loopback replica startup, exact database deletion and replica shutdown.                                             |
| Backend, Vite and Chromium lifecycle          | PASS    | Dynamic ports 50406/50407 were released; owned browser and child processes closed without cleanup errors.                                         |
| Deterministic synthetic fixtures              | PASS    | Five users, two products, inventory, pickup, settings, coupon, order, payment and immutable receipt were created only in the disposable database. |
| Desktop, tablet and mobile browser acceptance | PASS    | `npm run test:browser` passed 15/15 cases in `artifacts/browser-acceptance/2026-12-04T07-37-43-279Z-0c2a8452/`.                                   |
| Browser diagnostic collectors                 | PASS    | Controlled console, page, request and HTTP probes were detected; ordinary cases had no unexpected diagnostic failures or external requests.       |
| Public tunnel isolation                       | PASS    | The final run used ephemeral localhost only and reports `publicTunnelUsed: false`; the existing port 5173 tunnel was not changed.                 |
| External tunnel access restrictions           | BLOCKED | Tunnel access controls could not be independently verified. Synthetic privileged accounts remain prohibited from external exposure.               |
| Formatting                                    | PASS    | `npm run format` completed with no outstanding changes reported by Prettier.                                                                      |
| Cleanup, syntax and structural lint           | PASS    | `npm run cleanup:check` passed 185 backend syntax checks, 334 punctuation checks and structural lint.                                             |
| Unit suite                                    | PASS    | 97 passed, 2 expected opt-in PDF tests skipped, 0 failed.                                                                                         |
| Integration suite                             | PASS    | Six suites passed with 52 reported tests and disposable replica-set cleanup.                                                                      |
| Client production build                       | PASS    | Vite 8.3.4 built 1,815 transformed modules successfully.                                                                                          |
| Receipt and refund Chromium PDF generation    | PASS    | Opt-in command passed 7/7 tests, including genuine Chromium receipt and refund-confirmation PDFs.                                                 |
| Root and client dependency audits             | PASS    | Read-only registry audits reported 0 known vulnerabilities in both locked dependency trees.                                                       |

## Browser and workflow acceptance matrix

| Area                | Status  | Executed evidence                                                                                                                               | Outstanding scope                                                                                                    |
| ------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Shared UI           | PASS    | Desktop/tablet/mobile storefront navigation, anonymous redirect, keyboard Escape modal dismissal, empty state and diagnostic collectors passed. | Broader manual assistive-technology and visual-state review remains a production-host check.                         |
| Accounts            | PARTIAL | Customer login, anonymous rejection, logout/session boundary, profile persistence and address creation/reload passed.                           | Registration, verification/resend, password reset, email change and avatar provider flows need controlled inboxes.   |
| Storefront          | PARTIAL | Product filtering, public cost redaction, guest cart merge, owner-scoped wishlist, cross-account isolation and valid coupon application passed. | A manual unavailable-product presentation check remains outstanding.                                                 |
| Checkout            | PASS    | All five supported fulfilment/payment combinations created valid orders; quote redaction and same-key recovery passed without duplicate orders. | Paystack-hosted continuation is covered under the external payment blocker.                                          |
| Payments            | BLOCKED | Unit and integration policy coverage passed for success, pending, failure, late, duplicate, webhook and refund states.                          | A real Paystack test transaction, signed callback and provider refund require operator-controlled test credentials.  |
| Inventory           | PARTIAL | Browser checkout reserved stock; integration coverage passed FIFO, cancellation restoration, capacity, movement and stale-update checks.        | Manual Admin Inventory UI history inspection remains outstanding.                                                    |
| Staff               | PARTIAL | Admin/Super Admin role boundaries, enrolled authenticator gate, courier/pickup workspaces and cross-role route rejection passed.                | Fresh authenticator enrollment and account-recovery separation need controlled operator accounts.                    |
| Handoff             | PARTIAL | Admin readiness, courier dispatch, invalid-code rejection, valid prepaid delivery and offline pickup completion passed.                         | Expiry, reissue and reconciliation UI paths were not completed in the browser batch.                                 |
| Customer follow-up  | PARTIAL | Review eligibility modal, keyboard dismissal, notification-preference persistence and synthetic newsletter signup passed.                       | Review moderation/resubmission and reminder dismissal were not completed through the browser UI.                     |
| Email and media     | BLOCKED | Network isolation prevented accidental provider calls.                                                                                          | Brevo controlled-inbox delivery, link expiry, Cloudinary upload/crop/delete and Google OAuth require operator setup. |
| Financial documents | PARTIAL | Owner-only receipt HTML, real Chromium PDF signature, test label, reference and cross-account denial passed; both renderer smoke tests passed.  | A provider-verified processed refund confirmation still needs an end-to-end Paystack test refund.                    |

## Confirmed defect fixed

The browser batch demonstrated that the client stored wishlist contents in one browser-wide local key, allowing a customer item to appear after signing in as a courier. The client now uses the existing owner-scoped wishlist API, merges guest items only into the signing-in account and resets to guest state on logout or session rejection. The release case now proves the customer item does not appear in the courier account.

## External and production blockers

| Gate                                                         | Status  | Blocker                                                                                                                     |
| ------------------------------------------------------------ | ------- | --------------------------------------------------------------------------------------------------------------------------- |
| Paystack provider acceptance and refund                      | BLOCKED | Requires isolated provider test credentials, webhook/callback configuration and an operator-approved transaction.           |
| Brevo controlled-inbox delivery                              | BLOCKED | Requires a verified sender and controlled recipient inbox.                                                                  |
| Cloudinary media lifecycle                                   | BLOCKED | Requires isolated Cloudinary test assets and operator approval for upload/delete operations.                                |
| Google OAuth callback                                        | BLOCKED | Requires a configured test client, callback origin and operator-controlled Google account.                                  |
| HTTPS tunnel external acceptance                             | BLOCKED | Access restrictions have not been verified; privileged synthetic fixtures must remain localhost-only.                       |
| Hosting runtime, reverse proxy and Chromium sandbox          | BLOCKED | Deployment target has not been selected and tested.                                                                         |
| Production replica permissions, indexes, backup and rollback | BLOCKED | Must be verified against the selected production environment without destructive seeds.                                     |
| Production account and business-data approval                | BLOCKED | Unique Super Admin, staff enrollment, prices, delivery areas, pickup agreements and support details need operator approval. |
| Approval to open production checkout                         | BLOCKED | Requires operator acceptance of every outstanding provider and production gate.                                             |
