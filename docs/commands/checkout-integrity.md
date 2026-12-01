# Checkout integrity (FIN-01 and FIN-02)

## Installation

- Back up the database and stop all old application server instances before deploying this update. Do not run old count-based numbering code alongside the new allocator.
- Deploy the backend and client together. No new dependencies or environment variables are needed. Refresh open browser tabs after updating.
- Startup creates the unique order number, user/checkout key and checkout attempt indexes. The `ordercounters` and `checkoutattempts` collections are created automatically. Do not reseed or renumber existing orders. If an index fails to build, resolve the data conflict before accepting orders.
- Run `npm run format`, `npm run cleanup:check`, `npm run test:unit`, and `npm run build --prefix client`.

## Checkout request contract

`POST /api/v1/orders` requires an authenticated, verified user and a UUID v4 `Idempotency-Key` header. Generate a new random key for each intentional checkout. Retain the key when a request times out or the outcome is unknown. Clients must send the same normalized checkout details when retrying. Prices and stock continue to be calculated on the server.

- `201`: new order committed; stock, offline coupon usage and order-received notification/outbox are committed in the same transaction.
- `200`: existing order returned; no new inventory movement, coupon redemption, notification or payment initialization is requested by checkout.
- `409`: key already belongs to a different request, the attempt was closed, or an ordinary checkout conflict occurred.
- `GET /api/v1/orders/checkout-attempt` with the same header retrieves the user's committed order, if any. A `404` is not proof that an in-flight checkout cannot commit.
- `POST /api/v1/orders/checkout-attempt/close` with the same header either fences an uncommitted attempt (`abandoned`) or returns its committed order (`completed`). It never cancels an existing order, refunds payment, or restores stock. A delayed POST cannot create an order with an abandoned key.

The attempt record and order key have separate unique indexes. The transaction writes the attempt before pricing and changes it to completed alongside the order. Keep attempt records and counters for the lifetime of the order system. Never purge them independently, including abandoned keys, unless a separately designed retention protocol can guarantee old retries cannot be replayed. A backup must include these collections and orders together.

The storefront shares one saved checkout key per authenticated user in same-origin browser storage, protected by Web Locks. Only the random key, request digest and known order ID are stored, not the delivery address. A previous checkout can be checked even if the cart is empty or stock no longer supports a quote. Recovering an existing order uses the existing result/payment-status page; it does not automatically initiate payment or clear an unrelated cart. Start new checkout explicitly checks or closes the prior attempt before issuing another key. If a previously unknown order committed, the user is directed to it first.

Browser storage, Web Locks, and Web Crypto must be available (HTTPS or localhost). The server guarantees idempotency for the same key and account. Independent devices, cleared browser storage, separate browser profiles or deliberately new keys represent separate intents; they are not deduplicated by cart contents. Check order history before retrying from a different device. Checkout idempotency is not a replacement for cart mutation concurrency or verified payment/refund reconciliation.

## Order references

New references preserve `NRJ-YYYY-MM-NNNN`. The month is calculated in Africa/Lagos, independent of server time zone. The first allocation for a month seeds the counter from the highest existing numeric suffix for that prefix, including numbers greater than 9999. Atomic, majority-acknowledged increments allocate numbers outside the order transaction. Aborted transactions may leave gaps; the sequence is not gapless accounting. No existing order is renamed. A historical number already deleted before the first counter initialization cannot be recovered from missing records. Once initialized, do not reset the counter, manually assign production numbers, or restore it separately from orders.

## Integration and manual testing

Run only against a disposable replica set with permission to create and drop a randomly named test database. Never use the live application database URI. No Paystack calls or actual emails are sent by the checkout concurrency suite.

```powershell
$env:CHECKOUT_TEST_MONGO_URI = "<disposable replica-set connection URI>"
node --test Backend/tests/checkoutConcurrencyIntegration.test.js
Remove-Item Env:CHECKOUT_TEST_MONGO_URI
```

Also run the existing opt-in fulfilment and payment suites with their dedicated disposable replica set variables. Test the storefront with a normal checkout, double click, identical concurrent tabs, a lost response followed by reload, a changed address/coupon, failed stock validation and safe reset, and a previously completed checkout followed by a genuinely new order. Test online in Paystack test mode and offline with test orders. Review the resulting inventory, coupon usage and order history. Do not use live payment keys for testing.
