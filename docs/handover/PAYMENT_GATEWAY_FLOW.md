# Payment gateway integration flow (Razorpay)

How BijliWala360 takes the **technician / vendor registration fee** through Razorpay, from the
Pay button to the ledger, and what happens on failure, double payment, rejection and refund.
Client invoice and advertiser payments use the same gateway, webhook and reconciliation parts
(sections 3, 7 and 9).

**Advertiser payments (since 2026-12-24)** also ask Razorpay directly after checkout, like the
registration fee, so a captured payment settles without waiting for the webhook. If a payment is
still stuck in *Pending confirmation* (webhook missing or late), a Super Admin or Finance Admin
clicks **Check with Razorpay** on **Advertising → Ad payments**. It looks the order up at Razorpay
and settles a captured payment the normal way (invoice, ledger, campaign booked); a different
amount is flagged for reconciliation instead.

Related: set-up checklist in [INTEGRATIONS.md](INTEGRATIONS.md#razorpay), environment variables
in [ENVIRONMENT.md](ENVIRONMENT.md), API reference in [../API.md](../API.md).

---

## 1. The short version

1. The technician chooses a plan, then clicks **Pay** in the payment section of the registration
   page.
2. The **server** works out the amount from the plan and creates a Razorpay **order**. The
   browser never sends an amount.
3. The browser opens **Razorpay Checkout**. The technician picks UPI, card, net banking or a
   wallet *inside Razorpay's window*. Card numbers, CVVs and UPI PINs never reach our servers.
4. On success, Razorpay hands the browser a **signed result**. The browser sends it to our API.
5. The API checks the signature, then **asks Razorpay directly** whether the payment was
   captured. If it was, the fee is marked **Paid** immediately: ledger entries, notification and
   audit record are all written.
6. **Submit Application** (right-hand summary panel) becomes enabled. The technician submits
   when ready. Paying never submits automatically.
7. Razorpay's **webhook** arrives a few seconds later as a backup. If the fee was already
   settled, it changes nothing.
8. A **reconciliation** run compares Razorpay's list of payments with ours and flags any
   difference.

```mermaid
sequenceDiagram
    autonumber
    actor T as Technician (browser)
    participant W as Web app
    participant A as BijliWala API
    participant R as Razorpay
    participant DB as MongoDB

    T->>W: Click "Pay"
    W->>A: POST /registrations/me/payments/online (Idempotency-Key)
    A->>DB: Load registration + plan snapshot (amount from server)
    A->>R: Check earlier unfinished orders (double-charge guard)
    A->>R: POST /v1/orders {amount, INR, receipt, notes}
    R-->>A: order_id
    A->>DB: registration_payments: status CREATED
    A-->>W: paymentId, keyId, orderId, amount
    W->>R: Open Checkout (checkout.js)
    T->>R: Pays (UPI / card / net banking / wallet)
    R-->>W: razorpay_payment_id, razorpay_order_id, razorpay_signature
    W->>A: POST /registrations/me/payments/:id/verify
    A->>A: Verify HMAC signature (key secret)
    A->>DB: status PENDING_CONFIRMATION
    A->>R: GET /v1/payments/:payment_id (up to 3 tries, 1.5 s apart)
    R-->>A: status "captured", amount
    A->>DB: Transaction: SUCCESS + ledger + fee PAID + notification + audit
    A-->>W: Payment view (SUCCESS)
    W-->>T: "Fee paid" and Submit Application enabled
    R-)A: Webhook payment.captured / order.paid (backup)
    A->>DB: Stored once and processed: no change (already SUCCESS)
```

---

## 2. Parts involved

| Part | Where | Job |
|---|---|---|
| Registration page | `apps/web/src/routes/provider/onboarding.tsx` | Pay button, payment status, Submit Application in the summary panel |
| Payment helper | `apps/web/src/features/providers/api.ts` (`payOnline`) | Creates the order, loads `checkout.js`, opens Checkout, sends the signed result |
| Payment service | `apps/api/src/modules/registrations/payments.service.ts` | Orders, verification, settlement, double-charge guard, webhook handling, offline payments, refunds |
| Gateway adapter | `apps/api/src/core/finance/payment-gateway.ts` | Razorpay REST calls (orders, payments, refunds) and signature checks. A **fake** gateway is used in development when no keys are set |
| Webhook intake | `apps/api/src/core/finance/webhooks.ts` | `POST /api/v1/webhooks/razorpay`: verifies the signature on the raw body, stores the event once, queues it |
| Ledger | `REGISTRATION` book | Double-entry posting for every settled fee and refund |
| Reconciliation | `apps/api/src/modules/finance/reconciliation.service.ts` | Compares Razorpay's payments with both books |
| Security headers | `apps/api/src/bootstrap.ts`, `infra/nginx/web.conf` | Allow `checkout.razorpay.com` / `api.razorpay.com` in the Content Security Policy |

Collections: `registration_payments`, `registration_refunds`, `webhook_events`,
`ledger_entries` (registration book), `provider_registrations` (fee state), `audit_logs`.

---

## 3. Configuration

| Variable | Purpose |
|---|---|
| `RAZORPAY_KEY_ID` | Public key id (`rzp_live_…` / `rzp_test_…`), sent to the browser to open Checkout |
| `RAZORPAY_KEY_SECRET` | Server only. Authenticates REST calls and signs checkout results |
| `RAZORPAY_WEBHOOK_SECRET` | Server only. Must equal the secret entered in Razorpay › Webhooks |

- **All three set:** the live Razorpay gateway is used.
- **None set:** the built-in **fake gateway** is used (development only). It signs results and
  webhooks exactly as Razorpay does, and no money moves.
- **Production** (`NODE_ENV=production`) refuses to start without all three. If only some are
  set, a warning is logged at start-up.

**Razorpay dashboard › Settings › Webhooks:**

- URL: `https://<your-domain>/api/v1/webhooks/razorpay`
  (currently `https://subtle-aqua-stork-46.hostingersite.com/api/v1/webhooks/razorpay`)
- Secret: the same value as `RAZORPAY_WEBHOOK_SECRET`
- Events: `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed`

**Auto-capture** must be on (Razorpay › Settings › Payment capture), so payments move from
*authorized* to *captured* within seconds.

---

## 4. Step by step: online payment

### 4.1 Create the order: `POST /api/v1/registrations/me/payments/online`

Signed-in technician or vendor. The `Idempotency-Key` header makes a double click or retry
return the same answer instead of creating a second order.

1. **Load the registration**:
   - No plan chosen → `REGISTRATION_PLAN_REQUIRED`.
   - Fee already paid or waived, or the plan has no fee → `REGISTRATION_ALREADY_PAID`.
2. **Amount from the server.** Base, GST and total come from the **plan snapshot** saved on the
   registration when the plan was chosen (PAY-07). Later plan price changes do not affect it.
3. If an **offline payment is waiting for verification** → `STATE_CONFLICT`.
4. **Double-charge guard** (section 6).
5. **Create the Razorpay order**:

   ```json
   POST https://api.razorpay.com/v1/orders
   {
     "amount": 100,
     "currency": "INR",
     "receipt": "reg_<paymentId>",
     "notes": { "domain": "REGISTRATION", "paymentId": "<id>", "registrationId": "<id>" }
   }
   ```

   `notes.domain` is how the webhook later knows which part of the system the payment belongs to.
6. **Save** a `registration_payments` record: `mode: ONLINE`, `status: CREATED`,
   `gateway.orderId`, and the base/tax/total amounts.
7. **Reply** with what Checkout needs:

   ```json
   {
     "paymentId": "<our id>",
     "mode": "live",
     "razorpay": {
       "keyId": "rzp_live_…",
       "orderId": "order_…",
       "amount": 100,
       "currency": "INR",
       "name": "BijliWala360",
       "description": "<plan name> fee"
     }
   }
   ```

### 4.2 Razorpay Checkout (browser)

- `checkout.js` is loaded from `https://checkout.razorpay.com/v1/checkout.js` once, on demand.
- `new Razorpay({ key, order_id, amount, currency, name, description, handler, modal.ondismiss }).open()`.
- The technician chooses the payment method **in Razorpay's window**. Our page has no method
  picker.
- **Closed without paying:** nothing is sent. The record stays `CREATED` and the technician can
  click Pay again.
- **Success:** `handler` receives `razorpay_payment_id`, `razorpay_order_id` and
  `razorpay_signature`.
- **Fake gateway** (development only): instead of Checkout, the browser calls
  `POST /api/v1/dev/payments/simulate`, which returns a correctly signed result and delivers a
  signed webhook.

### 4.3 Verify and settle: `POST /api/v1/registrations/me/payments/:paymentId/verify`

Body: the three `razorpay_*` fields.

1. The payment must belong to this user's registration, and its `orderId` must match
   `razorpay_order_id`. Otherwise `NOT_FOUND`.
2. **Signature check:**
   `HMAC_SHA256(order_id + "|" + payment_id, RAZORPAY_KEY_SECRET) == razorpay_signature`,
   compared in constant time. On a mismatch → `VALIDATION_FAILED`, and nothing changes.
3. Status `CREATED → PENDING_CONFIRMATION`, recording `signatureVerifiedAt`.
4. **Ask Razorpay directly** (`GET /v1/payments/:id`), up to 3 tries 1.5 s apart. The browser's
   word alone is never trusted.
   - **`captured`** and the amount matches → **settle** (4.4).
   - **`authorized` / `created`** → wait and retry, because auto-capture normally follows within
     seconds.
   - **Failed, refunded, a different order, or Razorpay unreachable** → leave it at
     `PENDING_CONFIRMATION`. The webhook or reconciliation will finish it.
   - **Amount mismatch** → logged as an error and not settled.
5. Returns the payment. The page refreshes and shows **Paid**, and Submit Application is enabled
   once the profile and documents are complete.

### 4.4 Settlement: one success path for every route

The same function settles a payment whether it came from verify, the webhook, the double-charge
guard or an offline verification. It runs in **one database transaction**:

1. **Conditional update:** `status → SUCCESS` only if the payment is not already final. A
   duplicate webhook, a retry or a race finds nothing to update and stops, so the money is
   counted **exactly once**.
2. Saves the Razorpay payment id and method (`upi`, `card`, …) and sets
   `capturedPaise = amountPaise`.
3. **Ledger** (registration book):

   | Account | Debit | Credit |
   |---|---|---|
   | `GATEWAY_CLEARING` (online) or `BANK` (offline) | total | |
   | `REGISTRATION_REVENUE` | | base fee |
   | `GST_OUTPUT` | | GST |

4. **Registration fee state → `PAID`**. This unlocks Submit Application.
5. **Notification** `registration.payment_received` (critical priority) to the technician.
6. **Audit record** `registration_payment.succeeded`, marked as financial.

---

## 5. Webhook flow: `POST /api/v1/webhooks/razorpay`

This is a backup to section 4.3, and the main route when the browser closes before
confirmation.

```mermaid
flowchart TD
    A[Razorpay POSTs event] --> B{x-razorpay-signature valid?<br/>HMAC_SHA256 of raw body}
    B -- no --> X[401 WEBHOOK_SIGNATURE_INVALID]
    B -- yes --> C[Store in webhook_events<br/>unique provider + event id]
    C -- already stored --> D[200 duplicate: true, nothing else]
    C -- new --> E[Outbox event in the same transaction<br/>200 received]
    E --> F{event type}
    F -- payment.captured / order.paid --> G{order known? amount equal?}
    G -- unknown order --> I1[IGNORED]
    G -- amount differs --> I2[FAILED: AMOUNT_MISMATCH]
    G -- ok --> H[Settlement 4.4<br/>no-op if already SUCCESS]
    F -- payment.failed --> J[FAILED only if still CREATED or<br/>PENDING_CONFIRMATION]
    F -- refund.processed --> K[Refund PROCESSED + ledger]
    F -- refund.failed --> L[Refund FAILED, reservation released]
    F -- other --> M[IGNORED]
```

- **Raw body:** the API keeps the raw request bytes (`rawBody: true` in `main.ts`) because the
  signature is calculated over them.
- **Fast reply:** Razorpay gets `200` as soon as the event is stored. Processing happens
  afterwards through the outbox, and failures are retried.
- **Idempotent:**
  - The event id (`x-razorpay-event-id`, or a hash of the body) is unique, so repeats are
    acknowledged and ignored.
  - Settlement is conditional (4.4).
- **Monotonic:** a late `payment.failed` can never downgrade a captured payment.
- **Routing:** `notes.domain` (`REGISTRATION`, `BUSINESS` or `ADVERTISING`) sends the event to
  the right module.

---

## 6. Double-charge guard

Before every new order, the API checks this registration's **unfinished online payments**
(`CREATED` / `PENDING_CONFIRMATION`, last 7 days) **with Razorpay**
(`GET /v1/orders/:id/payments`):

| What Razorpay reports | What happens |
|---|---|
| An attempt was **captured** (e.g. the browser closed before confirming) | That payment is settled now. The new charge is refused with `REGISTRATION_ALREADY_PAID`: "We found your earlier payment and confirmed it. No new payment is needed." |
| An attempt is still **authorized** (the bank is processing) | Refused with `STATE_CONFLICT`: "Your previous payment is still being confirmed by your bank…" |
| Nothing paid | A new order is created as normal |
| Razorpay cannot be reached | No new order (error). A charge is never risked blind |

---

## 7. Payment statuses

```mermaid
stateDiagram-v2
    [*] --> CREATED: order created
    CREATED --> PENDING_CONFIRMATION: signed checkout result verified
    CREATED --> SUCCESS: webhook / guard finds captured
    PENDING_CONFIRMATION --> SUCCESS: Razorpay says captured
    CREATED --> FAILED: payment.failed
    PENDING_CONFIRMATION --> FAILED: payment.failed
    [*] --> PENDING_VERIFICATION: offline payment recorded
    PENDING_VERIFICATION --> SUCCESS: finance verifies (2nd person)
    PENDING_VERIFICATION --> REJECTED: finance rejects
    SUCCESS --> PARTIALLY_REFUNDED: part refunded
    SUCCESS --> REFUNDED: fully refunded
    PARTIALLY_REFUNDED --> REFUNDED
```

| Status | Meaning | Fee state on the registration |
|---|---|---|
| `CREATED` | Order made, nothing paid yet | Unpaid |
| `PENDING_CONFIRMATION` | Signed result received, waiting for Razorpay to confirm capture | Unpaid |
| `PENDING_VERIFICATION` | Offline payment recorded, waiting for Finance | Pending |
| `SUCCESS` | Money received and booked | **Paid** |
| `FAILED` | Razorpay reported a failure | Unpaid (can pay again) |
| `REJECTED` | Offline payment refused by Finance | Unpaid |
| `PARTIALLY_REFUNDED` / `REFUNDED` | Refund processed | Paid (refund shown) |

`SUCCESS`, `FAILED`, `REJECTED`, `PARTIALLY_REFUNDED` and `REFUNDED` are final for settlement.
Nothing can move a payment back to "paid again".

---

## 8. Offline payments (bank transfer, cheque, cash)

Only available on plans that allow it, through the bank-transfer link on the registration page.

1. The technician records it with `POST /registrations/me/payments/offline`: method, reference,
   date and a **proof** document. The status is `PENDING_VERIFICATION`. A reference already used
   on another payment is refused (`DUPLICATE_PAYMENT_REFERENCE`).
2. Finance verifies it in **Admin › Finance › To verify**
   (`POST /admin/registration-payments/:id/verify`, permission `payment.verify`).
   - **Maker-checker:** the person who recorded it cannot verify it.
   - On verification it goes through the same settlement (4.4), with `BANK` instead of
     `GATEWAY_CLEARING`.
3. Or Finance rejects it with a reason (`…/reject`). The fee goes back to unpaid.
4. An admin can also **waive** the fee with a reason. The fee state becomes `WAIVED` and no
   ledger entry is made.

---

## 9. Refunds

### 9.1 When a refund is created

When an admin **rejects a registration**, a refund request is created automatically
(`PENDING_APPROVAL`). The amount follows the plan's refund policy, applied to the amount
captured. No money moves yet.

### 9.2 Approval: `POST /admin/registration-refunds/:id/approve`

Requires permission `refund.approve`.

1. **Maker-checker:** the person who requested the refund cannot approve it.
2. In one transaction:
   - claim the refund (`PENDING_APPROVAL` → `PROCESSING` for online, `APPROVED` for offline);
   - **reserve** the amount on the payment, only if
     `refunded + this refund ≤ captured`. Otherwise `REFUND_EXCEEDS_CAPTURED`. This prevents
     refunding more than was paid, even with two approvals at once.
3. **Online:** `POST https://api.razorpay.com/v1/payments/:payment_id/refund` with the amount and
   `notes.domain = REGISTRATION`.
   - If Razorpay replies `processed` → marked `PROCESSED` immediately.
   - Otherwise the `refund.processed` / `refund.failed` webhook finishes it.
   - If the Razorpay call fails → the refund is `FAILED` and the reservation is released.
4. **Offline:** Finance pays it outside the system, then records the bank reference
   (`…/offline-complete`).
5. **Rejecting** a refund request (`…/reject`, with a reason) closes it and no money moves.

Ledger on processing: debit `REGISTRATION_REVENUE` / `GST_OUTPUT`, credit `GATEWAY_CLEARING` or
`BANK`. The payment becomes `PARTIALLY_REFUNDED` or `REFUNDED`.

---

## 10. Reconciliation

- **Gateway run:** scheduled (`reconciliation.daily`, needs the background worker). It can also be
  started by hand in **Admin › Reconciliation**, which needs `reconciliation.manage`.
  - It lists Razorpay's payments for the period and matches them to both books (registration and
    business) by Razorpay payment id.
  - Results:
    - `MATCHED`
    - `MISSING_LOCAL`: captured at Razorpay, unknown to us
    - `MISSING_EXTERNAL`: we have it, Razorpay does not
    - `AMOUNT_MISMATCH`
    - `STATUS_MISMATCH`
  - Every difference stays in the run until someone matches it by hand or resolves it with a note.
- **Bank run:** import a bank statement (CSV/XLSX) to match verified offline payments.
- Settlement (payout) matching is not built.

---

## 11. Security summary

| Risk | Control |
|---|---|
| Browser changes the amount | Amount comes only from the server's plan snapshot. Webhook and capture amounts must equal it |
| Forged "payment successful" | HMAC signature with the key secret, **and** the API asks Razorpay itself before settling |
| Forged webhook | HMAC over the raw body with the webhook secret. Invalid → 401 |
| Duplicate webhooks, retries, double clicks | Unique event id, idempotency key on order creation, conditional settlement |
| Paying twice | Double-charge guard (section 6) |
| Late failure after success | Monotonic status updates |
| Over-refunding | Reserved under a `refunded + amount ≤ captured` condition |
| Card / UPI data | Entered only in Razorpay's window. Never sent to or stored by us |
| One person moving money alone | Maker-checker on offline verification and refund approval |
| Traceability | Audit record for every settlement, refund and decision (financial records kept 7 years) |
| Page security headers | CSP allows only `checkout.razorpay.com`, `api.razorpay.com` and `lumberjack.razorpay.com` |

---

## 12. Errors the technician may see

| Code | When | What to do |
|---|---|---|
| `REGISTRATION_PLAN_REQUIRED` | Pay clicked before choosing a plan | Choose a plan |
| `REGISTRATION_ALREADY_PAID` | Fee already settled, or an earlier payment was found and confirmed | Nothing. Refresh the page |
| `STATE_CONFLICT` | Offline payment waiting, or bank still authorising a previous attempt | Wait a few minutes and refresh |
| `VALIDATION_FAILED` | Checkout signature did not verify | Contact support. Nothing was settled |
| `INTERNAL_ERROR` "payment provider could not process…" | Razorpay unreachable or refused | Try again later |
| `OFFLINE_NOT_ALLOWED` | Plan must be paid online | Use Pay |

---

## 13. Testing

**Development (no keys, fake gateway):** click Pay. The simulator returns a signed result and a
signed webhook, and the fee shows Paid at once.

**Razorpay test mode (`rzp_test_…` keys):**

1. Pay with the test card `4111 1111 1111 1111` (any future expiry, any CVV), or UPI
   `success@razorpay`. The fee shows **Paid** within seconds, even before the webhook.
2. Pay with UPI `failure@razorpay`. The payment becomes **Failed** and Pay can be tried again.
3. Close the Checkout window without paying. Nothing changes and Pay still works.
4. **Double charge:** pay, then close the tab before the page confirms. Open the page and click
   Pay again. You see "We found your earlier payment…" and no second charge.
5. **Webhook:** Razorpay › Webhooks › the endpoint › recent deliveries show `200`.
   `webhook_events` holds the event as `PROCESSED`.
6. **Refund:**
   - Reject a paid registration. A refund appears in **Admin › Finance › Refunds** as
     *Pending approval*.
   - A *different* admin approves it, and Razorpay shows the refund.
7. **Reconciliation:** Admin › Reconciliation › run for today. There should be no mismatches.

**Automated:**

- `apps/api/test/modules/onboarding.int-spec.ts`: orders, signature, settlement, double-charge,
  webhooks, refunds.
- `apps/api/src/core/http/http.spec.ts`: CSP for Checkout.
