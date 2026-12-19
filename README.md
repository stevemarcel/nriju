<p align="center">
  <img src="client/public/assets/logos/nriju-logo-full-colour.png" alt="Nriju" width="260" />
</p>
<p align="center"><strong>A full-stack Nigerian food commerce platform</strong></p>
<p align="center">Customer storefront · Commerce administration · Courier and pickup operations</p>

![Status](https://img.shields.io/badge/status-portfolio%20project-9A2B21)
[![License: MIT](https://img.shields.io/badge/license-MIT-2E7D32)](LICENSE)
![QA](https://img.shields.io/badge/browser%20acceptance-17%2F17-success)
![API](https://img.shields.io/badge/API-REST%20%2Fapi%2Fv1-9A2B21)
![Auth](https://img.shields.io/badge/auth-JWT%20%2B%20Google-2563EB)
![Payments](https://img.shields.io/badge/payments-Paystack-01495A)
![Email](https://img.shields.io/badge/email-Brevo-3969FF)

[![Tech stack](https://skillicons.dev/icons?i=react,vite,tailwind,redux,express,nodejs,mongodb,javascript,html,css)](#tech-stack)

Nriju models the complete shopping and operational lifecycle of a Nigerian food retail business offering freshly prepared meals, packaged foods, dried and frozen products, cooking ingredients, snacks and beverages, from browsing and checkout to inventory reservation, payment verification, delivery, pickup and post-purchase support.

**Live showcase:** [nriju.onrender.com](https://nriju.onrender.com)

**Project status:** hosted portfolio demonstration, not a commercial store. The application uses the real Paystack API in test mode; no real money is debited, and no purchases or deliveries are fulfilled. Hosted on Render's free tier, so the first request after inactivity may take longer to respond.

## Contents

1. [Project overview](#project-overview)
2. [Application showcase](#application-showcase)
3. [Features](#features)
4. [Design system](#design-system)
5. [Technology and architecture](#technology-and-architecture)
6. [Getting started](#getting-started)
7. [Engineering documentation](#engineering-documentation)
8. [Deployment](#deployment)
9. [License](#license)

## Project overview

Nriju brings together a responsive food storefront and dedicated workspaces for customers, administrators, couriers and pickup staff. Its product catalogue spans ready-to-eat meals, everyday cooking essentials, packaged foods, dried and frozen proteins, snacks and drinks. It is designed around inventory integrity, role-aware access, reliable payment and fulfilment workflows, and a consistent visual identity.

| Property                | Details                                                                                                               |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Product domain          | Prepared meals, soups, swallows, cooking ingredients, packaged foods, dried and frozen proteins, snacks and beverages |
| Application             | React single-page application and Express REST API                                                                    |
| Data                    | MongoDB replica set; transactional inventory and order operations                                                     |
| Authentication          | HTTP-only JWT cookies, Google OAuth, staff authenticators                                                             |
| Payments                | Paystack, pay on delivery and pay at pickup where eligible                                                            |
| Media and communication | Cloudinary and Brevo                                                                                                  |
| Hosting model           | Express serves the built SPA and API on one origin                                                                    |

## Application showcase

Explore the customer storefront and dedicated administration, courier and pickup workspaces. Select any image to open its full-size version. The [complete screenshot gallery](docs/screenshots/README.md) contains all 22 committed captures across seven collections, including storefront, account, administration, staff operations, mobile views, financial documents and transactional emails.

**Gallery status:** All 22 screenshot files are present in the repository. The gallery documents the redesigned application; file presence does not imply visual or privacy clearance. Use synthetic data only and retain test-mode markings on financial documents.

### Storefront

<p align="center">
  <a href="docs/screenshots/storefront/home.webp">
    <img src="docs/screenshots/storefront/home.webp" alt="Nriju storefront homepage" width="100%" />
  </a>
</p>

[Homepage](docs/screenshots/storefront/home.webp)

<p align="center">
  <a href="docs/screenshots/storefront/shop.webp">
    <img src="docs/screenshots/storefront/shop.webp" alt="Product catalogue and shopping filters" width="49%" />
  </a>
  <a href="docs/screenshots/storefront/product-detail.webp">
    <img src="docs/screenshots/storefront/product-detail.webp" alt="Product detail page and purchase options" width="49%" />
  </a>
</p>

[Shop](docs/screenshots/storefront/shop.webp) · [Product details](docs/screenshots/storefront/product-detail.webp)

### Administration

<p align="center">
  <a href="docs/screenshots/admin/dashboard.webp">
    <img src="docs/screenshots/admin/dashboard.webp" alt="Administration dashboard and business summaries" width="100%" />
  </a>
</p>

[Admin dashboard](docs/screenshots/admin/dashboard.webp)

### Staff operations

<p align="center">
  <a href="docs/screenshots/operations/courier.webp">
    <img src="docs/screenshots/operations/courier.webp" alt="Courier delivery operations workspace" width="49%" />
  </a>
  <a href="docs/screenshots/operations/pickup.webp">
    <img src="docs/screenshots/operations/pickup.webp" alt="Pickup location operations workspace" width="49%" />
  </a>
</p>

[Courier portal](docs/screenshots/operations/courier.webp) · [Pickup portal](docs/screenshots/operations/pickup.webp)

### Mobile experience

<p align="center">
  <a href="docs/screenshots/mobile/home.webp">
    <img src="docs/screenshots/mobile/home.webp" alt="Mobile storefront homepage" width="31%" />
  </a>
  <a href="docs/screenshots/mobile/shop.webp">
    <img src="docs/screenshots/mobile/shop.webp" alt="Mobile product catalogue" width="31%" />
  </a>
  <a href="docs/screenshots/mobile/account.webp">
    <img src="docs/screenshots/mobile/account.webp" alt="Mobile customer account" width="31%" />
  </a>
</p>

[Homepage](docs/screenshots/mobile/home.webp) · [Shop](docs/screenshots/mobile/shop.webp) · [Account](docs/screenshots/mobile/account.webp)

<details>
<summary><strong>More application views</strong></summary>

### Shopping and customer account

<p align="center">
  <a href="docs/screenshots/storefront/checkout.webp">
    <img src="docs/screenshots/storefront/checkout.webp" alt="Checkout and fulfilment selection" width="49%" />
  </a>
  <a href="docs/screenshots/account/dashboard.webp">
    <img src="docs/screenshots/account/dashboard.webp" alt="Customer account overview" width="49%" />
  </a>
</p>

[Checkout](docs/screenshots/storefront/checkout.webp) · [Account dashboard](docs/screenshots/account/dashboard.webp)

<p align="center">
  <a href="docs/screenshots/storefront/cart.webp">
    <img src="docs/screenshots/storefront/cart.webp" alt="Shopping cart and order totals" width="49%" />
  </a>
  <a href="docs/screenshots/storefront/cart-drawer.webp">
    <img src="docs/screenshots/storefront/cart-drawer.webp" alt="Shopping cart drawer" width="49%" />
  </a>
</p>

[Cart](docs/screenshots/storefront/cart.webp) · [Cart drawer](docs/screenshots/storefront/cart-drawer.webp)

<p align="center">
  <a href="docs/screenshots/storefront/checkout-pickup.webp">
    <img src="docs/screenshots/storefront/checkout-pickup.webp" alt="Checkout with pickup fulfilment selected" width="49%" />
  </a>
  <a href="docs/screenshots/account/orders.webp">
    <img src="docs/screenshots/account/orders.webp" alt="Customer order history and order actions" width="49%" />
  </a>
</p>

[Pickup checkout](docs/screenshots/storefront/checkout-pickup.webp) · [Order history](docs/screenshots/account/orders.webp)

### Administration tools

<p align="center">
  <a href="docs/screenshots/admin/products.webp">
    <img src="docs/screenshots/admin/products.webp" alt="Administration product management" width="49%" />
  </a>
  <a href="docs/screenshots/admin/inventory.webp">
    <img src="docs/screenshots/admin/inventory.webp" alt="Inventory management and stock controls" width="49%" />
  </a>
</p>

[Products](docs/screenshots/admin/products.webp) · [Inventory](docs/screenshots/admin/inventory.webp)

<p align="center">
  <a href="docs/screenshots/admin/orders.webp">
    <img src="docs/screenshots/admin/orders.webp" alt="Administration order management" width="100%" />
  </a>
</p>

[Orders](docs/screenshots/admin/orders.webp)

### Financial documents

<p align="center">
  <a href="docs/screenshots/documents/receipt.webp">
    <img src="docs/screenshots/documents/receipt.webp" alt="Test-mode payment receipt" width="49%" />
  </a>
  <a href="docs/screenshots/documents/refund-confirmation.webp">
    <img src="docs/screenshots/documents/refund-confirmation.webp" alt="Test-mode refund confirmation" width="49%" />
  </a>
</p>

[Payment receipt](docs/screenshots/documents/receipt.webp) · [Refund confirmation](docs/screenshots/documents/refund-confirmation.webp)

### Transactional emails

<p align="center">
  <a href="docs/screenshots/emails/email-verification.webp">
    <img src="docs/screenshots/emails/email-verification.webp" alt="Branded email verification message" width="49%" />
  </a>
  <a href="docs/screenshots/emails/order-confirmation.webp">
    <img src="docs/screenshots/emails/order-confirmation.webp" alt="Branded order confirmation message" width="49%" />
  </a>
</p>

[Email verification](docs/screenshots/emails/email-verification.webp) · [Order confirmation](docs/screenshots/emails/order-confirmation.webp)

</details>

For additional views, see the [complete screenshot gallery](docs/screenshots/README.md). Capture only synthetic data and follow the [Visual Assets Guide](docs/visual-assets.md#screenshot-gallery).

## Features

### Customer storefront and account

- Browse products, categories and featured collections with search, filters and responsive product details.
- Guest cart and wishlist with owner-scoped synchronization, coupon validation and checkout recovery.
- Delivery or pickup selection, service-area validation, capacity and stock checks, and supported payment combinations.
- Email/password registration, verification, Google sign-in, password reset and support-assisted account recovery.
- Account dashboard, avatar cropping, saved addresses, order history, notifications and preferences.
- Verified payment receipts and refund confirmations, with HTML views and PDF downloads.
- Eligible product reviews, moderation feedback, review reminders and newsletter subscription management.
- About, Contact, Delivery, FAQ, Help, Returns, Privacy and Terms pages.

### Administration

- Dashboard summaries, sales and activity reporting.
- Product, category and batch inventory management, stock adjustments and movement history.
- Order preparation, dispatch, pickup readiness, payment review, offline reconciliation and controlled refund authorization.
- User administration, single Super Admin invariant, staff authentication and activity audit trails.
- Coupons, reviews, newsletter subscribers, pickup locations and application settings.

### Courier and pickup workspaces

- Assigned courier orders, dispatch and delivery handoff verification.
- Location-scoped pickup queues, collection history and code reissue for expired handoffs.
- Authorized offline payment collection and reconciliation; distinct payment and fulfilment states.

### Commerce and security foundations

- Integer-kobo money representation, FIFO inventory reservations, transactional order creation and eligible stock restoration.
- Idempotent checkout attempts and independently verified Paystack payment and refund evidence.
- Account-scoped sessions, cart and wishlist; staff step-up authentication and role boundaries.
- Branded transactional emails, Cloudinary image management and genuine Chromium-generated financial PDFs.

## Design system

<p align="center">
  <img src="client/public/assets/logos/nriju-logo-full-colour.png" alt="Nriju primary wordmark" width="230" />
  &nbsp;&nbsp;
  <img src="client/public/assets/logos/nriju-logomark-colour.png" alt="Nriju logomark" width="64" />
</p>

The visual identity combines warm food photography, editorial storefront layouts and a restrained operational interface. Customer pages and staff workspaces share consistent semantic controls while keeping their own appropriate layouts.

| Token           | Value     | Role                              |
| --------------- | --------- | --------------------------------- |
| Pepper Red      | `#9A2B21` | Primary actions and active states |
| Plantain Yellow | `#FCBB31` | Highlights                        |
| Warm Cream      | `#FFFAF3` | Soft surfaces                     |
| Deep Burgundy   | `#270A0A` | Primary text                      |
| Secondary Text  | `#7A7070` | Supporting copy                   |
| White           | `#FFFFFF` | Main background                   |

**Typography:** Bricolage Grotesque for headings, Manrope for body and interface text, and Lucide for interface icons. The canonical tokens and semantic button classes live in [`client/src/styles/index.css`](client/src/styles/index.css).

See the [Visual Assets Guide](docs/visual-assets.md) for logos, photography, image dimensions, Cloudinary media, favicons, transactional branding and screenshot maintenance.

## Technology and architecture

### Tech Stack

#### Backend

| Technology             | Role                             |
| ---------------------- | -------------------------------- |
| Node.js                | Runtime                          |
| Express                | HTTP API framework               |
| MongoDB + Mongoose     | Persistence & schema validation  |
| JWT                    | Signed, revocable session tokens |
| Passport Google OAuth2 | Social login                     |
| Multer                 | Multipart upload handling        |
| Cloudinary             | Remote image storage             |
| Brevo                  | Transactional email              |
| Paystack               | Payments                         |
| express-rate-limit     | Rate limiting                    |

#### Frontend

| Technology       | Role                                    |
| ---------------- | --------------------------------------- |
| React 19         | UI library                              |
| Vite             | Dev server & build tool                 |
| Tailwind v4      | Styling                                 |
| Redux Toolkit    | Client state (auth, cart, wishlist, UI) |
| TanStack Query   | Server-state caching                    |
| React Router v7  | SPA routing                             |
| Axios            | API client                              |
| Lucide React     | Icons                                   |
| Sonner           | Toast notifications                     |
| react-image-crop | Avatar cropping                         |

### System architecture

```mermaid
flowchart TD
    Browser[React storefront and workspaces] --> Client[Axios and React Query]
    Client --> API[Express REST API /api/v1]
    API --> Auth[Authentication, roles and rate limits]
    Auth --> Controllers[Controllers]
    Controllers --> Services[Domain services and policies]
    Services --> DB[(MongoDB replica set)]
    Services --> Paystack[Paystack]
    Services --> Brevo[Brevo]
    Services --> Cloudinary[Cloudinary]
    Services --> PDF[Chromium PDFs]
    Paystack -->|Signed webhook| API
```

In development, Vite serves the SPA on port 5173 and proxies API requests to Express on port 5000. In a deployment, Express serves `client/dist` and `/api/v1` from the same HTTPS origin. Transactions require a MongoDB replica set.

### Project structure

```text
nriju/
  Backend/
    config/          Database, Cloudinary and Passport
    controllers/     Documented HTTP handlers
    middleware/      Authentication, rate limits, uploads, errors and audit
    models/          Mongoose schemas and indexes
    routes/          Express route registration
    services/        Domain logic and external providers
    utils/           Shared policies and helpers
    scripts/         Maintenance and diagnostic commands
    seed/            Development fixtures and private user configuration
    tests/           Unit and integration suites
    vendor/          Bundled staff QR implementation and licenses
    server.js        Application entry point
  client/
    public/          Brand assets, imagery and application icons
    src/             Pages, UI components, hooks, slices, services and styles
  docs/
    commands/        Engineering and release procedures
    qa/              Release acceptance report
    screenshots/     Application showcase gallery and captures
    visual-assets.md Asset and screenshot guidance
  scripts/
    browser-acceptance/  Isolated Playwright runner and fixtures
    cleanup-check.mjs    Repository checks and unit test entry point
    cleanup-eslint.config.mjs  Structural lint rules
    test-integration.mjs       Isolated MongoDB integration runner
  AGENTS.md          Repository editing standards
  LICENSE            MIT software license
  ASSET-LICENSE.md   Visual asset licensing scope
```

## Getting started

### Prerequisites

- Node.js 22.13+ (use a supported LTS version compatible with the locked dependencies) and npm.
- MongoDB Atlas or a local replica set.
- Provider test credentials for the features being exercised: Paystack, Brevo, Cloudinary and Google OAuth.
- Compatible Chromium and cached MongoDB 8.2.6 for the isolated acceptance suites. See the [browser testing instructions](docs/commands/browser-acceptance.md).

### Installation

From the project root:

```powershell
npm ci
npm ci --prefix client
```

If refreshing an existing installation, preserve the cached MongoDB binary before running root `npm ci`. See [isolated integration setup](docs/commands/phase-2-validation.md).

### Configuration

For a fresh installation only:

```powershell
Copy-Item .env.example .env
```

Fill in the local `.env` with independent secrets and test credentials. Never commit this file. For an existing installation, merge new settings without replacing working values. See [Environment variables](#environment-variables).

### Run locally

```powershell
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:5000`
- API: `http://localhost:5000/api/v1`

### Optional development seed

**Destructive operation:** `npm run seed` deletes categories, products, inventory, users and coupons in the configured database. Use a dedicated disposable development database, not an existing shared or production database. The application and isolated test suites do not require this seed command.

`Backend/seed/users.js` is a private local configuration file and is ignored by Git. The tracked [`users.example.js`](Backend/seed/users.example.js) mirrors the original five-account schema: one Super Admin, one Admin and three customers, using synthetic identities and no personal media.

For a fresh clone, create the local seed file without overwriting an existing copy:

```powershell
if (-not (Test-Path Backend/seed/users.js)) {
    Copy-Item Backend/seed/users.example.js Backend/seed/users.js
}
```

Add the following optional seed-only variables to the private root `.env`, replacing every placeholder with a different strong development password before seeding:

```dotenv
SEED_SUPER_ADMIN_PASSWORD=
SEED_ADMIN_PASSWORD=
SEED_CUSTOMER_1_PASSWORD=
SEED_CUSTOMER_2_PASSWORD=
SEED_CUSTOMER_3_PASSWORD=
```

Each password must contain at least 15 characters and fit within bcrypt's 72-byte UTF-8 limit. The example checks these values before the seed runner connects to the database or deletes records. Existing custom `users.js` files must be checked separately: this example does not change the seed runner or validate all custom fixture files. The User model hashes passwords when `User.create()` saves them. Use the normal staff authenticator enrollment flow after signing in; example users do not bypass it. The `.test` email addresses are synthetic and are not deliverable inboxes.

Confirm the intended `MONGO_URI` and `MONGO_DB_NAME` explicitly, check that every local user has a valid password and that exactly one Super Admin exists, then run only if you intend to reset that disposable database:

```powershell
npm run seed
```

Do not add personal emails, real passwords, private Cloudinary avatar identifiers or real staff identities to the tracked example. Never use the general-purpose seed for production provisioning.

### Scripts

| Root                       | Action                                        |
| -------------------------- | --------------------------------------------- |
| `npm start`                | Start Express server                          |
| `npm run server`           | Nodemon-started server                        |
| `npm run client`           | Start Vite dev server                         |
| `npm run dev`              | Runs backend + frontend concurrently          |
| `npm run seed`             | Seed MongoDB (dev only)                       |
| `npm run build`            | Build SPA & install deps                      |
| `npm run format`           | Format first-party source                     |
| `npm run cleanup:check`    | Read-only syntax, punctuation and lint checks |
| `npm run test:unit`        | Unit tests (PDF browser tests opt-in)         |
| `npm run test:integration` | Isolated local MongoDB integration suites     |
| `npm run test:browser`     | Isolated Playwright release acceptance tests  |

| Client            | Action             |
| ----------------- | ------------------ |
| `npm run dev`     | Vite dev server    |
| `npm run build`   | Production build   |
| `npm run lint`    | Lint (Eslint)      |
| `npm run preview` | Serve dist locally |

### Environment variables

| Variable                             | Required                      | Description                                                 |
| ------------------------------------ | ----------------------------- | ----------------------------------------------------------- |
| `NODE_ENV`                           | Yes                           | Set to production in production                             |
| `PORT`                               | Yes                           | Server port (default 5000)                                  |
| `MONGO_URI`                          | Yes                           | MongoDB connection string                                   |
| `JWT_SECRET`                         | Yes                           | Secret for JWT                                              |
| `SESSION_SECRET`                     | Yes                           | Independent OAuth state secret, at least 32 characters      |
| `HANDOFF_OTP_SECRET`                 | Recommended                   | Independent secret for handoff codes; keep stable           |
| `STAFF_AUTHENTICATOR_ENCRYPTION_KEY` | Required for staff enrollment | Independent 32-byte hex key; back up securely               |
| `TRUST_PROXY`                        | Conditional                   | Set to `1` only behind one trusted reverse proxy            |
| `TRUSTED_CLIENT_ORIGINS`             | Optional                      | Additional exact trusted browser origins                    |
| `MONGO_DB_NAME`                      | Optional                      | Explicit database override                                  |
| `RECEIPT_CHROMIUM_EXECUTABLE_PATH`   | Optional                      | Compatible Chromium executable for PDFs                     |
| `SALT`                               | Yes                           | bcrypt salt rounds                                          |
| `CLIENT_URL`                         | Yes                           | Frontend origin (e.g., https://yourdomain.com)              |
| `GOOGLE_CLIENT_ID`                   | Yes                           | Google OAuth client ID                                      |
| `GOOGLE_CLIENT_SECRET`               | Yes                           | Google OAuth client secret                                  |
| `PAYSTACK_SECRET_KEY`                | Yes                           | Paystack secret key                                         |
| `PAYSTACK_PUBLIC_KEY`                | Optional                      | Not consumed by the current server-side initialization flow |
| `BREVO_API_KEY`                      | Yes                           | Brevo API key                                               |
| `EMAIL_FROM`                         | Yes                           | Verified sender address                                     |
| `EMAIL_FROM_NAME`                    | Yes                           | Sender name                                                 |
| `CLOUDINARY_CLOUD_NAME`              | Yes                           | Cloudinary cloud name                                       |
| `CLOUDINARY_API_KEY`                 | Yes                           | Cloudinary API key                                          |
| `CLOUDINARY_API_SECRET`              | Yes                           | Cloudinary API secret                                       |

See `.env.example` for optional recovery configuration and callback URIs. Do not commit `.env`.

The five `SEED_*_PASSWORD` values are optional and only needed when using the example-based development seed. Keep them in the ignored `.env` or local process environment.

## Engineering documentation

### Verification status

The [release acceptance report](docs/qa/release-acceptance-report.md), updated December 5, 2026, records the latest tested baseline. These are historical results from the accepted code, not a guarantee that every environment or workflow is production-ready.

| Check                                  | Reported result                       |
| -------------------------------------- | ------------------------------------- |
| Browser acceptance                     | 17/17 passed                          |
| Unit tests                             | 106 passed, 2 opt-in skips            |
| Integration tests                      | 6 suites, 52 tests passed             |
| Chromium financial documents           | 7/7 passed                            |
| Production client build                | Passed                                |
| Formatting, syntax and structural lint | Passed                                |
| Paystack test charge and refund        | Verified in test mode                 |
| Brevo and Cloudinary                   | Controlled provider checks passed     |
| Google OAuth and application webhook   | Outstanding isolated HTTPS acceptance |

### Validation commands

```powershell
npm run format
npm run cleanup:check
npm run test:unit
npm run test:integration
npm run build --prefix client
```

Run browser acceptance separately with `npm run test:browser`. It owns its temporary MongoDB database, loopback servers, synthetic accounts and Chromium lifecycle; it does not require the normal development server or general seed. See [Browser acceptance](docs/commands/browser-acceptance.md) for viewport options and artifact locations.

### Engineering references

| Document                                                          | Purpose                                             |
| ----------------------------------------------------------------- | --------------------------------------------------- |
| [AGENTS.md](AGENTS.md)                                            | Source organization, comments, UI and editing rules |
| [Cleanup](docs/commands/cleanup.md)                               | Formatting, lint and regression procedure           |
| [Phase 2 validation](docs/commands/phase-2-validation.md)         | Integration fixtures and opt-in PDF tests           |
| [Admin security](docs/commands/admin-security.md)                 | Staff security and account controls                 |
| [Checkout integrity](docs/commands/checkout-integrity.md)         | Checkout, payment and reservation integrity         |
| [Refund integrity](docs/commands/refund-integrity.md)             | Refund rules and reconciliation                     |
| [Browser acceptance](docs/commands/browser-acceptance.md)         | Isolated browser testing                            |
| [Release QA](docs/commands/release-qa.md)                         | Release gates and operator checks                   |
| [Release acceptance report](docs/qa/release-acceptance-report.md) | Executed evidence and outstanding scope             |
| [Visual assets](docs/visual-assets.md)                            | Branding, media and gallery maintenance             |

### API reference

Base URL: `/api/v1` (dev: `http://localhost:5000/api/v1`). The tables below summarize key workflows, not every endpoint. The authoritative registrations are in `Backend/routes/`, and handler descriptions, full paths and access requirements are in `Backend/controllers/`.

| Workflow            | Representative endpoints                                                                                                                             | Access                                                                           |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Authentication      | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`                                                                                       | Public, trusted browser origin for mutations                                     |
| Email verification  | `POST /auth/verify-email`, `POST /auth/resend-verification`                                                                                          | Authenticated (unverified allowed)                                               |
| Account             | `GET /auth/me`, `PUT /auth/me`                                                                                                                       | Authenticated; updates require verified email                                    |
| Storefront          | `GET /products`, `GET /products/featured`, `GET /products/:slug`, `GET /categories`                                                                  | Public                                                                           |
| Cart and wishlist   | `GET /cart`, `POST /cart/items`, `POST /cart/merge`, `GET /wishlist`                                                                                 | Verified account                                                                 |
| Checkout            | `POST /checkout/quote`, `POST /orders`, `GET /orders/checkout-attempt`, `POST /orders/checkout-attempt/close`                                        | Verified account; order creation and attempt recovery require an idempotency key |
| Orders              | `GET /orders`, `GET /orders/:id`                                                                                                                     | Verified account; detail restricted to owner or administrator                    |
| Financial documents | `GET /orders/:id/receipt`, `GET /orders/:id/refunds/:reference/confirmation`                                                                         | Verified order owner; matching payment evidence required                         |
| Payments            | `POST /payments/initialize`, `POST /payments/verify/:reference`, `POST /payments/orders/:id/check`                                                   | Verified account; ownership checked                                              |
| Webhooks            | `POST /payments/webhook`                                                                                                                             | Valid Paystack signature                                                         |
| Refunds             | `POST /payments/admin/:id/refund`                                                                                                                    | Enrolled Super Admin with fresh staff verification                               |
| Reviews             | `GET /reviews/:productId`, `POST /reviews`, `PATCH /reviews/:id`                                                                                     | Public read; verified eligible customer for mutations                            |
| Inventory           | `GET /inventory`, `GET /inventory/stats`, `GET /inventory/:productId/batches`, `POST /inventory/:productId/add`, `POST /inventory/:productId/adjust` | Enrolled administrator                                                           |
| Settings            | `GET /settings/public`, `PUT /settings`                                                                                                              | Public read; enrolled administrator for updates                                  |
| Newsletter          | `POST /newsletter`, `POST /newsletter/unsubscribe`                                                                                                   | Public; unsubscribe requires its secret                                          |

Other routes cover recovery, staff authenticator enrollment and verification, courier and pickup workspaces, notifications, moderation and administration. Consult their actual controller/route files before changing a consumer. Administrative authorization includes staff enrollment, not just the role. Paystack confirmation and refunds require independent provider evidence; a client redirect is not proof of payment.

#### Checkout request example

Send a fresh UUID v4 in the `Idempotency-Key` header for a new checkout intent. Reuse the same key for an identical retry. Prices and availability are calculated on the server.

```json
{
  "items": [{ "productId": "507f1f77bcf86cd799439011", "quantity": 1 }],
  "shippingAddress": {
    "name": "Example Customer",
    "phone": "08000000000",
    "line1": "Example address",
    "line2": "",
    "city": "Ikeja",
    "state": "Lagos"
  },
  "deliveryMethod": "own",
  "paymentMethod": "paystack"
}
```

Supported fulfilment values are `own`, `thirdparty` and `pickup`; payment values are `paystack`, `pay_on_delivery` and `pay_at_pickup`. The server enforces compatible combinations and service-area settings. Pickup requires a valid `pickupLocationId`. See `Backend/utils/checkoutIdentity.js` and `Backend/services/checkoutPricingService.js`.

### Business rules

| Area    | Rule                                                                                                              |
| ------- | ----------------------------------------------------------------------------------------------------------------- |
| Money   | All amounts stored in kobo; convert via `toKobo` helpers                                                          |
| Stock   | Derived from active inventory batches; FIFO reservations and eligible restoration are transactional.              |
| Coupons | Flat values & minOrder / maxDiscount stored in kobo; percent values stay as percentage                            |
| Reviews | Public only after admin moderation; approval triggers rating recalculation                                        |
| Orders  | Payment and fulfilment states are separate; only verified evidence or authorized handoff can complete collection. |

### Route ordering

Public product detail is already registered outside administrative middleware. Static product routes such as `/all` and `/stats` precede `/:slug`. Static notification and review routes also precede conflicting parameterized routes. Preserve this ordering and the existing authorization middleware when editing route files.

### Security notes

- Use strong random strings for `JWT_SECRET`, `SESSION_SECRET` and `HANDOFF_OTP_SECRET`.
- Serve over HTTPS in production.
- Preserve Paystack webhook HMAC-SHA512 signature verification and independent transaction verification.
- Rotate Google OAuth and Brevo API keys regularly.
- Keep Cloudinary API keys on the server only (never exposed in the browser).
- Enable `express-rate-limit` on sensitive auth endpoints.
- Audit role changes via the activity-log middleware.

- Keep seed users, private configuration, credentials and authenticated QA artifacts out of Git. Removing a tracked file does not erase earlier commits.
- Use synthetic data and isolated provider test credentials. Do not weaken role boundaries, rate limits or verification to simplify a demo.

### Troubleshooting

| Symptom                   | Likely cause                             | Fix                                                                                |
| ------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------- |
| Frontend cannot reach API | Backend not running / Vite proxy missing | Run `npm run dev`; verify `client/vite.config.js`                                  |
| MongoDB connection fails  | Wrong `MONGO_URI` or Atlas IP whitelist  | Check URI & IP whitelist                                                           |
| Seed fails                | DB offline / bad seed data               | Check local users.js, passwords and disposable DB; never retry on production       |
| Session lost on reload    | Cookie not set, wrong origin             | Verify the configured origin and cookie settings; HTTPS is required for production |
| Google login fails        | Redirect URI mismatch                    | Update callback URL in Google console                                              |
| Paystack redirect fails   | Use test keys or wrong order total       | Keep test keys in development; confirm key mode and amount in kobo                 |
| Order stays pending       | Webhook not configured                   | Setup webhook, verify signature                                                    |
| Emails not sent           | Brevo key wrong / DNS issue              | Verify Brevo key, SPF/DKIM/DMARC                                                   |
| Image upload fails        | Cloudinary creds incorrect               | Verify Cloudinary cloud name/key/secret                                            |
| Stock looks wrong         | Inventory mirror or movement discrepancy | Inspect active batches and movement history before any corrective operation        |
| Admin page blocked        | Role mis-assignment                      | Check verified role and authenticator enrollment                                   |

## Deployment

The portfolio showcase is deployed at [https://nriju.onrender.com](https://nriju.onrender.com) on Render's free tier, using the existing MongoDB Atlas database. This is a demonstration environment, not a commercial production launch. Paystack test-only enforcement is enabled.

Hosted checks have confirmed customer Google sign-in, staff identity verification, password reset, transactional email delivery, test payment verification and the simulated delivery workflow. Direct signed webhook delivery, hosted refund reconciliation and Chromium PDF downloads remain subject to separate verification.

The production server serves `client/dist` and the API from one HTTPS origin. Select the hosting provider and confirm its Node.js version, MongoDB replica-set connectivity, Chromium sandbox support and reverse-proxy configuration before deployment. The following is a release outline, not confirmation of production readiness.

1. Run the [release QA checklist](docs/commands/release-qa.md) in a disposable environment. Back up the intended database before any migration or index changes.
2. Install locked dependencies and build the client: `npm ci`, `npm ci --prefix client`, `npm run build --prefix client`.
3. Configure production environment variables securely. `CLIENT_URL` must be the canonical HTTPS origin. Set `TRUST_PROXY=1` only for exactly one trusted reverse proxy.
4. Provision the existing authorized Super Admin and staff authenticator enrollment. Do not use the destructive development seed for production provisioning.
5. Configure Google OAuth callback URIs, Paystack webhook (`/api/v1/payments/webhook`), verified Brevo sender and Cloudinary. Webhook HMAC verification is already implemented. Keep test credentials in staging; use live credentials only after approval.
6. Install a compatible Chromium binary with sandbox support for financial PDFs. Use `RECEIPT_CHROMIUM_EXECUTABLE_PATH` only if necessary. Verify the PDF smoke tests on the actual target host.
7. Start Express with `npm start` after the build. Configure HTTPS and the appropriate process supervision for the selected host. Ensure the proxy preserves the request host, protocol and client-IP information without trusting arbitrary forwarded headers.
8. Verify the deployed site, provider callbacks, background processing and logs before opening live checkout. Have a rollback plan that does not discard committed orders or payments.

## Contributors

- [Stephen Onyejuluwa](https://github.com/stevemarcel)

## License

The original Nriju application source code and associated software documentation are licensed under the [MIT License](LICENSE). You may use, modify and redistribute the covered software, including for commercial purposes, subject to the license conditions.

The Nriju brand identity and visual assets are separately scoped; see [Visual Asset Licensing](ASSET-LICENSE.md). The software license does not grant permission to reuse separately excluded branding or media. Third-party software, fonts and media remain subject to their respective licenses; bundled notices are preserved in [Backend/vendor/staff-qr/](Backend/vendor/staff-qr/).
