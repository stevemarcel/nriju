# Phase 2 validation and refund confirmations

Account > Orders > Refunds offers a PDF download only for a provider-verified processed refund. The owner-only endpoint requires the persisted Payment refund evidence to match the order history. A pending, failed or mismatched record returns 404. The document distinguishes the original payment, duplicate charge and late charge, labels test transactions, and records when Nriju verified processing. It does not certify bank credit or constitute a tax credit note. The original payment receipt remains unchanged. The same bounded Chromium renderer is shared by receipts and refund confirmations.

## Disposable integration database

Do not use your application database URI, run a seed, or use live Paystack keys. With Docker Desktop running Linux containers, start a dedicated temporary MongoDB replica set from PowerShell. The container binds its published port to loopback only and has no persistent volume. Do not reuse an existing container or database.

```powershell
docker run --rm -d --name nriju-integration-mongo -p 127.0.0.1:27018:27018 mongo:8.0 --replSet nriju-test --bind_ip_all --port 27018
```

After MongoDB starts, initialize the replica set once:

```powershell
docker exec nriju-integration-mongo mongosh --port 27018 --eval "rs.initiate({_id:'nriju-test',members:[{_id:0,host:'127.0.0.1:27018'}]})"
docker exec nriju-integration-mongo mongosh --port 27018 --eval 'db.hello().isWritablePrimary'
```

Once the last command returns `true`, run from the project root:

```powershell
npm run test:integration
```

The runner checks the dedicated replica set, invokes six integration suites sequentially with separate random database names, runs from an empty temporary directory and passes only a small allowlist of system environment variables plus the fixed test URI. Tests use synthetic users and gateway fixtures. The local environment must have the root dependencies installed. This is not an operating-system network sandbox; disconnect external network access if required by your QA policy. The application server is not launched. Inspect the individual test results, not just the aggregate exit code. Stop the container when finished:

```powershell
docker stop nriju-integration-mongo
```

## PDF smoke tests

```powershell
npx playwright-core install chromium
$env:RUN_RECEIPT_PDF_TESTS = "1"
node --test Backend/tests/receiptPdf.test.js Backend/tests/refundConfirmation.test.js
Remove-Item Env:RUN_RECEIPT_PDF_TESTS
```

## Browser and provider acceptance gates

Use a disposable application database and Paystack test mode only. Validate prepaid own-fleet delivery, pay on delivery, prepaid third-party delivery, prepaid pickup and pay at pickup. Check readiness, assignment, dispatch, wrong/expired codes, final handoff, receipts and payment reconciliation. Test repeated checkout and network interruptions, same-key retries, cancellation and expiry, late and duplicate charges, and authorized full refunds. Confirm that only the verified owner can download each document. Test desktop and mobile, loading/failure states and original receipt preservation.

Manual Paystack test-mode checks must use supported provider test flows. Never manufacture a successful payment or a refund against a live order. A clean unit suite does not prove gateway or database integration. Partial refunds, post-fulfilment returns, offline refunds, terminal failed-refund recovery, external refund reconciliation, chargebacks, net-settlement reporting and formal tax credit notes remain outstanding. Define accounting, authorization and inventory disposition rules before implementing those separately.
