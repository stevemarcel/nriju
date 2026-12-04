# Browser acceptance command

The browser acceptance runner starts its own MongoDB 8.2.6 replica set, synthetic application database, backend, Vite server and Chromium process. It never uses the database or provider credentials from `.env`.

## Prerequisites

- Install the locked root and client dependencies.
- Keep the exact MongoDB 8.2.6 binary cached under `node_modules/.cache/mongodb-memory-server`.
- Keep the Chromium revision expected by the installed `playwright-core` package available.

The runner disables MongoDB runtime downloads and allocates fresh ephemeral loopback ports for the backend and Vite. It does not bind the synthetic environment to the normal development ports, including a port already forwarded by a VS Code Dev Tunnel. It starts child processes directly, records their process IDs, and only stops those owned process trees.

## Commands

Run the smoke checks at desktop, tablet and mobile sizes, followed by the isolated release workflows:

```powershell
npm run test:browser
```

Run only the smaller smoke group:

```powershell
npm run test:browser -- smoke
```

Limit storefront coverage to one or more viewports:

```powershell
npm run test:browser -- --viewport=desktop
npm run test:browser -- --viewport=tablet,mobile
```

Launch a visible Chromium window for local debugging:

```powershell
npm run test:browser -- --headed --viewport=desktop
```

Supported viewports are `desktop`, `tablet` and `mobile`. The default `release` group runs smoke coverage at every selected viewport, then exercises the account, storefront, checkout, staff, handoff, customer follow-up and financial-document workflows at desktop size. The `smoke` group remains available for faster lifecycle checks.

## Isolation guarantees

- A new database name matching `nriju_browser_<random>` is generated for each run.
- The replica set binds to `127.0.0.1` and is verified with MongoDB `hello` before fixtures are created.
- The storefront uses an ephemeral `http://localhost:<port>` URL and Vite binds only to loopback.
- Child processes receive a small operating-system allowlist plus explicit synthetic application values. Application and provider values are not inherited.
- Node HTTP, HTTPS and Fetch clients reject non-loopback destinations.
- Chromium aborts non-loopback requests.
- Paystack, Brevo, Cloudinary and Google credentials are empty or synthetic and cannot authenticate.
- The general-purpose seed command is never called.
- The exact disposable database is dropped before the replica set stops.
- `.env` is never rewritten; acceptance values exist only in the owned child-process environments.

## HTTPS tunnel boundary

Browser acceptance always uses a dynamic localhost URL and refuses an external base URL because it creates synthetic Admin and Super Admin accounts. It does not delete, recreate or change an existing VS Code Dev Tunnel.

The future external-provider runner may reuse this lifecycle with `NRIJU_ACCEPTANCE_EXTERNAL_BASE_URL` only after the tunnel's access restrictions have been verified and `NRIJU_ACCEPTANCE_EXTERNAL_ACCESS_VERIFIED=1` is supplied to the parent process. Current groups fail closed if either setting attempts to expose them externally. An external fixture profile must exclude synthetic privileged accounts before external access is implemented.

Synthetic passwords and authenticator material remain in runner memory. Results, screenshots and backend/frontend logs are written beneath `artifacts/browser-acceptance/<run-id>/`, which is ignored by Git. `results.json` contains no credentials or database URI.

## Failure investigation

Inspect the run's `results.json`, screenshots, `backend.log` and `frontend.log`. A failing case attempts a screenshot before its context closes. Browser diagnostics fail ordinary cases on console errors, unhandled page errors, failed requests, unexpected HTTP errors or attempted external requests. Chromium `net::ERR_ABORTED` events from intentionally superseded SPA requests are excluded; the affected workflows still assert their resulting UI and server state.

The diagnostic probe case deliberately generates controlled failures and confirms that each detector records them. Those probe signals do not represent application failures.

After every run, confirm the result reports successful browser closure, child-process termination, database removal, replica-set shutdown, temporary-directory removal and release of both dynamically allocated application ports.
