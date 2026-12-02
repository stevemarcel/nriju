# Nriju release acceptance report

Last updated: 2026-12-02

## Status definitions

- `PASS`: Executed successfully with recorded evidence.
- `FAIL`: Executed and did not satisfy the acceptance criteria.
- `BLOCKED`: Cannot be executed safely or completely until a prerequisite is resolved.
- `NOT RUN`: Defined but not executed in the current acceptance batch.

## Automated and infrastructure gates

| Gate                                           | Status  | Evidence or blocker                                                                                                                                |
| ---------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| QA.0 isolated MongoDB replica-set lifecycle    | NOT RUN | Implemented by `npm run test:browser`; validation pending.                                                                                         |
| QA.0 backend and Vite lifecycle                | NOT RUN | Port, readiness, timeout, log and owned-process handling implemented; validation pending.                                                          |
| QA.0 deterministic synthetic fixtures          | NOT RUN | Customer, staff, catalog, inventory, pickup, settings, coupon, order and payment fixtures implemented; validation pending.                         |
| QA.0 desktop, tablet and mobile Chromium smoke | NOT RUN | Validation pending.                                                                                                                                |
| QA.0 browser diagnostic collectors             | NOT RUN | Controlled console, page, request and HTTP probes implemented; validation pending.                                                                 |
| Public tunnel isolation                        | PASS    | QA.0 uses dynamic localhost-only ports and refuses external base URLs while privileged fixtures exist. Existing tunnel configuration is untouched. |
| External tunnel access restrictions            | BLOCKED | The tunnel CLI is unavailable and the supplied URL could not be inspected by the available web tool. External acceptance remains disabled.         |
| Formatting                                     | NOT RUN | Run `npm run format` during QA.0 validation.                                                                                                       |
| Cleanup, syntax and lint gate                  | NOT RUN | Run `npm run cleanup:check` during QA.0 validation.                                                                                                |
| Unit suite                                     | NOT RUN | Expected baseline: 97 passed and 2 PDF tests skipped.                                                                                              |
| Integration suite                              | NOT RUN | Expected baseline: six suites and 52 reported tests passed.                                                                                        |
| Client production build                        | NOT RUN | Run `npm run build --prefix client`.                                                                                                               |
| Receipt Chromium PDF generation                | PASS    | Genuine Chromium PDF smoke test passed during the accepted environment diagnostic.                                                                 |
| Refund confirmation Chromium PDF generation    | PASS    | Genuine Chromium PDF smoke test passed during the accepted environment diagnostic.                                                                 |

## Browser and workflow acceptance matrix

| Area                | Status  | Acceptance scope                                                                                                                  | Current note                                                                                    |
| ------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Shared UI           | NOT RUN | Desktop/mobile navigation, focus, keyboard behavior, dropdowns, modal dismissal, loading, empty and error states                  | QA.0 covers only startup, basic navigation and error collection.                                |
| Accounts            | NOT RUN | Registration, verification, resend, password reset, Google OAuth, email change, session revocation, profile, avatar and addresses | QA.0 covers only synthetic login, protected account access and anonymous rejection.             |
| Storefront          | NOT RUN | Product filters, public cost redaction, cart/wishlist isolation, guest merge, unavailable products and coupon validity            | QA.0 covers only homepage and shop navigation.                                                  |
| Checkout            | NOT RUN | Five supported payment/fulfilment combinations, service areas, stock, capacity, interruption and idempotent recovery              | Reserved for QA.1 or QA.2 review.                                                               |
| Payments            | NOT RUN | Paystack test success, failure, pending, late and duplicate cases, signed webhooks, receipts and refunds                          | External provider work remains separate for QA.4.                                               |
| Inventory           | NOT RUN | FIFO reservation, restoration, counts, movement history and stale-update rejection                                                | Integration coverage is not a browser acceptance pass.                                          |
| Staff               | NOT RUN | Admin and Super Admin boundaries, authenticator flows, recovery separation, courier and pickup scope                              | QA.0 covers regular Admin dashboard access only.                                                |
| Handoff             | NOT RUN | Readiness, dispatch, invalid/expired codes, reissue, offline collection, reconciliation and completion                            | Reserved for later acceptance batches.                                                          |
| Customer follow-up  | NOT RUN | Reviews, reminders, dismissal, preferences and newsletter lifecycle                                                               | Reserved for later acceptance batches.                                                          |
| Email and media     | BLOCKED | Verified sender, controlled-inbox delivery, links, Cloudinary upload/crop/delete and asset paths                                  | Ordinary browser acceptance blocks external side effects; execute only with QA.4 test accounts. |
| Financial documents | NOT RUN | Owner-only receipt/refund HTML and PDF, labels, amounts, references and cross-account denial                                      | Renderer smoke tests passed separately; complete browser acceptance remains outstanding.        |

## Production gate

| Gate                                                        | Status  | Blocker                                                                         |
| ----------------------------------------------------------- | ------- | ------------------------------------------------------------------------------- |
| Hosting runtime, HTTPS, reverse proxy and Chromium sandbox  | BLOCKED | Deployment target has not been selected and tested.                             |
| Production replica-set permissions and indexes              | BLOCKED | Must be verified on the selected production database without destructive seeds. |
| Backup and rollback                                         | BLOCKED | Operator-approved procedures and evidence are outstanding.                      |
| Unique Super Admin and staff enrollment                     | BLOCKED | Must be verified in the target environment.                                     |
| Provider callbacks, webhooks and controlled test acceptance | BLOCKED | Reserved for QA.4 with isolated provider credentials.                           |
| Operator approval to open production checkout               | BLOCKED | Requires completion and approval of all release gates.                          |
