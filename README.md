# Nriju

![Status](https://img.shields.io/badge/status-active-success)
![API](https://img.shields.io/badge/API-REST%20%2Fapi%2Fv1-9A2B21)
![Auth](https://img.shields.io/badge/auth-JWT%20%2B%20Google-2563EB)
![Payments](https://img.shields.io/badge/payments-Paystack-01495A)
![Email](https://img.shields.io/badge/email-Brevo-3969FF)

[![Tech stack](https://skillicons.dev/icons?i=react,vite,tailwind,redux,express,nodejs,mongodb,javascript,html,css)](#tech-stack)

Nriju is a full‑stack e‑commerce platform for a Nigerian prepared & cooked food store. It gives the entire storefront journey (browsing, cart, checkout, payment, orders, reviews, wishlists) and an admin dashboard that manages products, orders, customers, coupons, inventory, reviews, notifications and settings.

| Property       | Details                                                       |
| -------------- | ------------------------------------------------------------- |
| **Product**    | Nigerian meals, soups, swallows, proteins & snacks            |
| **Type**       | Full‑stack SPA + REST API                                     |
| **Frontend**   | React 19, Vite, Tailwind v4, Redux Toolkit, TanStack Query    |
| **Backend**    | Node.js, Express, MongoDB, Mongoose                           |
| **API prefix** | /api/v1                                                       |
| **Auth**       | JWT cookies, Google OAuth, email verification, password reset |
| **Payments**   | Paystack                                                      |
| **Email**      | Brevo                                                         |
| **Media**      | Cloudinary                                                    |
| **Production** | Express serves client/dist as a single‑origin SPA             |

> **Read this first.**  
> Before shipping, follow the [release QA checklist](docs/commands/release-qa.md).

---

## Table of Contents

1. [Overview](#overview)
2. [Features](#features)
3. [Tech Stack](#tech-stack)
4. [Project Structure](#project-structure)
5. [Getting Started](#getting-started)
6. [Scripts](#scripts)
7. [Architecture](#architecture)
8. [API Reference](#api-reference)
9. [Deployment Guide](#deployment-guide)
10. [Environment Variables](#environment-variables)
11. [Business Rules](#business-rules)
12. [Visual Assets Guide](#visual-assets-guide)
13. [Troubleshooting](#troubleshooting)
14. [Route Ordering](#route-ordering)
15. [Security Notes](#security-notes)

---

## Overview

Nriju is built for perishable inventory. Money is stored as **kobo** (integer).
The backend calculates availability from active inventory batches and keeps order creation transactional, so stock deduction and order persistence stay consistent.

The frontend is a React SPA. In development Vite runs on **5173** and proxies /api to the Express backend on **5000**.
In production the same Express server serves the built SPA from client/dist, keeping cookies, OAuth callbacks and Paystack webhooks on one origin.

---

## Features

### Customer Storefront

- Browse by category, search, filters & featured items
- Product detail page – images, price, description, reviews
- Cart drawer & full cart page; quantity updates
- Checkout with delivery selection, coupon validation
- Paystack initialiser & verification
- Email/password login **or** Google OAuth
- Email verification & password‑reset flows
- Account dashboard – profile, avatar, addresses, orders, wishlist, password changes
- Static pages – About, Contact, Delivery, FAQ, Privacy, Returns, Terms

### Admin Dashboard

- Manage products, categories, inventory batches, orders, users, reviews, coupons, settings, notifications
- Upload images via Cloudinary (product & category)
- Dashboard stats & charts
- Review moderation
- Activity log inspection
- Create notifications

### Backend Services

- REST API under /api/v1
- MongoDB persistence (Mongoose schemas)
- JWT stored in an HttpOnly cookie; Authorization: Bearer fallback
- Passport Google OAuth2
- Rate limiting on sensitive auth endpoints
- Centralised error handling & activity logging
- Inventory availability from active batches
- Transactional order creation (FIFO stock deduction)
- Brevo transactional email
- Destructive development seed (`npm run seed`), for disposable databases only

---

## Tech Stack

### Backend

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

### Frontend

| Technology       | Role                                    |
| ---------------- | --------------------------------------- |
| React 19         | UI library                              |
| Vite             | Dev server & build tool                 |
| Tailwind v4      | Styling                                 |
| Redux Toolkit    | Client state (auth, cart, wishlist, UI) |
| TanStack Query   | Server‑state caching                    |
| React Router v7  | SPA routing                             |
| Axios            | API client                              |
| Lucide React     | Icons                                   |
| Sonner           | Toast notifications                     |
| react-image-crop | Avatar cropping                         |

---

## Project Structure

```text
nriju/
  Backend/
    config/          Database, Cloudinary and Passport
    controllers/     HTTP handlers with route and access documentation
    middleware/      Authentication, rate limiting, uploads, errors and audit
    models/          Mongoose schemas and indexes
    routes/          Express route registration
    services/        Business logic and external providers
    utils/           Shared policies and helpers
    scripts/         Standalone maintenance and diagnostic commands
    seed/            Development seed data and runner
    tests/           Unit and integration suites
    server.js        Application entrypoint
  client/
    public/          Public assets and icons
    src/             Pages, shared UI, hooks, slices, API services and styles
  docs/commands/     Development, maintenance and release procedures
  scripts/           Read-only cleanup and isolated integration runners
  AGENTS.md          Repository editing standards
```

---

## Getting Started

### Prerequisites

- **Node.js 22.13+** (use a supported Node.js LTS release compatible with the locked dependencies) and **npm**
- MongoDB Atlas or a local replica set (transactions require replica-set support)
- Cloudinary account
- Brevo account
- Paystack account
- Google OAuth credentials

### Install

```powershell
npm ci
npm ci --prefix client
npm run build --prefix client
```

### Configure

```powershell
Copy-Item .env.example .env
```

Edit the new .env with your own values (see section Environment Variables).

### Run Locally

```powershell
npm run dev
```

Backend `http://localhost:5000`

Frontend `http://localhost:5173` (Vite proxies /api)

### Seed Development Data

**Destructive:** the seed deletes existing category, product, inventory, user and coupon collections in the configured database. Use only a disposable development database. Supply valid development-only seed passwords before running; never run this command on a production or shared database.

```powershell
npm run seed
```

---

## Scripts

| Root                       | Action                                        |
| -------------------------- | --------------------------------------------- |
| `npm start`                | Start Express server                          |
| `npm run server`           | Nodemon‑started server                        |
| `npm run client`           | Start Vite dev server                         |
| `npm run dev`              | Runs backend + frontend concurrently          |
| `npm run seed`             | Seed MongoDB (dev only)                       |
| `npm run build`            | Build SPA & install deps                      |
| `npm run format`           | Format first-party source                     |
| `npm run cleanup:check`    | Read-only syntax, punctuation and lint checks |
| `npm run test:unit`        | Unit tests (PDF browser tests opt-in)         |
| `npm run test:integration` | Isolated local MongoDB integration suites     |
| `npm run test:browser`     | Isolated Playwright browser smoke tests       |

| Client            | Action             |
| ----------------- | ------------------ |
| `npm run dev`     | Vite dev server    |
| `npm run build`   | Production build   |
| `npm run lint`    | Lint (Eslint)      |
| `npm run preview` | Serve dist locally |

---

## Architecture

```bash
Browser
 └──> React SPA
          └──> Axios (client/src/services/api.js)
                └──> Vite proxy (dev) / Express server (prod)
                      └──> Express API (/api/v1)
                            ├── auth middleware
                            ├── rate limiting
                            ├── activity logging
                            ├── controllers
                            ├── models
                            └── MongoDB
```

### Auth

- `jwt` cookie (HttpOnly) or `Authorization: Bearer` header
- Guards: `auth`, `admin`, `superAdmin`

### Google OAuth

- `/auth/google` → start flow
- `/auth/google/callback` → callback (add to Google console)

### Payments

- `/payments/initialize` → start Paystack payment
- `/payments/verify/:reference` → verify transaction
- `/payments/webhook` → signed Paystack charge and refund events

### Inventory

- Stock is derived from active batches; legacy negative quantities are accounted for conservatively.
- Order creation reserves FIFO stock within a transaction. Eligible cancellation restores the reserved allocation.

---

## API Reference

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

### Checkout request example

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

---

## Deployment Guide

The production server serves `client/dist` and the API from one HTTPS origin. Select the hosting provider and confirm its Node.js version, MongoDB replica-set connectivity, Chromium sandbox support and reverse-proxy configuration before deployment. The following is a release outline, not confirmation of production readiness.

1. Run the [release QA checklist](docs/commands/release-qa.md) in a disposable environment. Back up the intended database before any migration or index changes.
2. Install locked dependencies and build the client: `npm ci`, `npm ci --prefix client`, `npm run build --prefix client`.
3. Configure production environment variables securely. `CLIENT_URL` must be the canonical HTTPS origin. Set `TRUST_PROXY=1` only for exactly one trusted reverse proxy.
4. Provision the existing authorized Super Admin and staff authenticator enrollment. Do not use the destructive development seed for production provisioning.
5. Configure Google OAuth callback URIs, Paystack webhook (`/api/v1/payments/webhook`), verified Brevo sender and Cloudinary. Webhook HMAC verification is already implemented. Keep test credentials in staging; use live credentials only after approval.
6. Install a compatible Chromium binary with sandbox support for financial PDFs. Use `RECEIPT_CHROMIUM_EXECUTABLE_PATH` only if necessary. Verify the PDF smoke tests on the actual target host.
7. Start Express with `npm start` after the build. Configure HTTPS and the appropriate process supervision for the selected host. Ensure the proxy preserves the request host, protocol and client-IP information without trusting arbitrary forwarded headers.
8. Verify the deployed site, provider callbacks, background processing and logs before opening live checkout. Have a rollback plan that does not discard committed orders or payments.

---

## Environment Variables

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

---

## Business Rules

| Area    | Rule                                                                                                              |
| ------- | ----------------------------------------------------------------------------------------------------------------- |
| Money   | All amounts stored in kobo; convert via `toKobo` helpers                                                          |
| Stock   | Derived from active inventory batches; FIFO reservations and eligible restoration are transactional.              |
| Coupons | Flat values & minOrder / maxDiscount stored in kobo; percent values stay as percentage                            |
| Reviews | Public only after admin moderation; approval triggers rating recalculation                                        |
| Orders  | Payment and fulfilment states are separate; only verified evidence or authorized handoff can complete collection. |

---

## Visual Assets Guide

_Badges:_ Shields.io & Skillicons (see top of file).

_Screenshots:_ place under `docs/screenshots/` (suggest 1600 × 900).

![Home](docs/screenshots/home.png)

![Admin](docs/screenshots/admin.png)

_Favicons/App Icons:_ keep under client/public/ so Vite copies to dist.
Current files:

- favicon.svg
- favicon-16x16.png
- favicon-32x32.png
- apple-touch-icon.png
- android-chrome-192x192.png
- android-chrome-512x512.png
- site.webmanifest

---

## Troubleshooting

| Symptom                   | Likely cause                             | Fix                                                                         |
| ------------------------- | ---------------------------------------- | --------------------------------------------------------------------------- |
| Frontend cannot reach API | Backend not running / Vite proxy missing | Run `Npm run dev`; verify `client/vite.config.js`                           |
| MongoDB connection fails  | Wrong `MONGO_URI` or Atlas IP whitelist  | Check URI & IP whitelist                                                    |
| Seed fails                | DB offline / bad seed data               | Verify disposable database and valid seed inputs; never retry on production |
| Session lost on reload    | Cookie not set, wrong origin             | Ensure `CLIENT_URL` is HTTPS and same as cookie domain                      |
| Google login fails        | Redirect URI mismatch                    | Update callback URL in Google console                                       |
| Paystack redirect fails   | Use test keys or wrong order total       | Keep test keys in development; confirm key mode and amount in kobo          |
| Order stays pending       | Webhook not configured                   | Setup webhook, verify signature                                             |
| Emails not sent           | Brevo key wrong / DNS issue              | Verify Brevo key, SPF/DKIM/DMARC                                            |
| Image upload fails        | Cloudinary creds incorrect               | Verify Cloudinary cloud name/key/secret                                     |
| Stock looks wrong         | Inventory mirror or movement discrepancy | Inspect active batches and movement history before any corrective operation |
| Admin page blocked        | Role mis‑assignment                      | Check verified role and authenticator enrollment                            |

---

## Route Ordering

Public product detail is already registered outside administrative middleware. Static product routes such as `/all` and `/stats` precede `/:slug`. Static notification and review routes also precede conflicting parameterized routes. Preserve this ordering and the existing authorization middleware when editing route files.

---

## Security Notes

- Use strong random strings for `JWT_SECRET`, `SESSION_SECRET` and `HANDOFF_OTP_SECRET`.
- Serve over HTTPS in production.
- Preserve Paystack webhook HMAC‑SHA512 signature verification and independent transaction verification.
- Rotate Google OAuth and Brevo API keys regularly.
- Keep Cloudinary API keys on the server only (never exposed in the browser).
- Enable `express-rate-limit` on sensitive auth endpoints.
- Audit role changes via the activity‑log middleware.

## Contributors

- [Stephen Onyejuluwa](https://github.com/stevemarcel)

## License

The package manifest declares ISC. Confirm the intended distribution license before publishing; no standalone license file is included in this repository snapshot.

Enjoy deploying Nriju!
