# Full Paystack refunds and payment review

This increment implements a deliberately restricted full-refund workflow. It does not enable unattended refunds or real-money testing.

## Supported operations

- Full charge refund for a confirmed, paid, unassigned, unprepared Paystack order with no other unresolved attempts. This stops fulfilment, closes the order after independent provider confirmation and releases its coupon redemption. Existing receipt remains unchanged. Stock stays excluded from saleable inventory; inspect and reconcile it separately using inventory records. Never assume returned food is saleable.
- Refund of a separately verified late charge for a closed order, or a duplicate charge with a different reference from the accepted payment. These never restore stock or reverse the original accepted charge.
- Authorization is restricted to the Super Admin with a fresh sign-in and TOTP grant bound to the payment and session. The client confirms the exact charge amount, environment and kind. Amounts are integer kobo and include verified customer-borne fees.

Open Admin > Payments > Details. Re-verify the charge if evidence is missing. Select Authorize full refund, review the information and verify identity. The system durably records the authorization and freezes fulfilment before contacting Paystack. For an uncertain submission, check the refund first; Resume authorized refund uses the same unique merchant reference and a new identity grant. Never create a new reference to work around a timeout. An existing external refund is not eligible for automatic adoption or duplicate creation.

## Evidence and operations

Paystack's Create Refund response is not proof of completion. The refund is read back using `GET /refund?reference=...`. Its merchant reference, transaction ID, provider refund ID, environment, currency and exact amount must match. Only `processed` establishes completion. The timestamp in Nriju records when completion was verified, not the bank credit timestamp. Signed refund webhooks trigger verification and a read-only worker checks outstanding refunds every five minutes; neither automatically creates a refund. Paystack may take additional time to credit the customer after processing. Test and live environments must not be interchanged.

Refund evidence and authorization are stored on the Payment. Orders carry a customer-safe refund history; Account > Orders shows it separately from the original receipt. Audit entries, in-app notifications and transactional email outbox records cover authorization and completion. Test-mode messages are labelled. The original payment receipt is not edited. Full refunds of the main charge are excluded by the existing refunded-order revenue filter. Additional financial reporting remains a separate task.

Unknown attempts more than 30 minutes beyond payment expiry enter review without releasing stock. A read-only worker continues bounded gateway checks; staff may also re-verify through Admin Payments. Only a verified terminal unpaid outcome can clear that particular review or a valid success can confirm an eligible reserved order. An unknown outcome must not be treated as failure.

`needs-attention`: work with the existing refund in Paystack, then recheck. `failed`, external refunds, disputes, partial refunds, paid orders already in preparation or dispatched, offline payment returns and provider mismatches remain manual review cases. Do not create replacement refunds for those cases through this workflow. Formal credit-note/PDF issuance, post-fulfilment returns, verified refund retries with new references after terminal failure, chargebacks and full net-settlement reconciliation are not implemented in this increment. Do not operate the Paystack dashboard and Nriju refund submission concurrently for the same charge. These limits must be resolved before accepting real-money transactions.

## Verification

Run `npm run format`, `npm run cleanup:check`, `npm run test:unit` and `npm run build --prefix client`.

With a disposable, transaction-capable replica set only, execute:

```powershell
$env:REFUND_TEST_MONGO_URI = "<disposable replica-set URI>"
node --test Backend/tests/refundLifecycleIntegration.test.js
Remove-Item Env:REFUND_TEST_MONGO_URI
```

The integration suite creates and drops a randomly named database. Its Paystack responses are simulated; it does not contact the real provider. Separately test the actual gateway using a dedicated Paystack test integration, including timeout, duplicate reference, processed/pending/needs-attention/failed responses and signed webhook delivery, before live operation. No live refunds or production data changes are authorized by this patch.

Reference: https://paystack.com/docs/payments/refunds/ and https://paystack.com/docs/api/refund/.
