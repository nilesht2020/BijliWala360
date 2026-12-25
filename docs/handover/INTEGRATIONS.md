# Payment and third-party integration guide

How each external service is connected, what to configure on the provider's side and how to test
it. Variable details: [ENVIRONMENT.md](ENVIRONMENT.md). Code: `apps/api/src/core/finance/`
(payments) and `apps/api/src/core/channels/` (messages).

## Razorpay

Used for registration fees (technicians and vendors), client invoice payments, advertiser campaign
payments and refunds.

**Flow.** The server creates an order for an amount it computes itself (never the browser's
amount). The browser opens Razorpay Checkout; the checkout signature is verified and the payment
moves to "pending confirmation". For registration fees the API then asks Razorpay directly and
settles a captured payment at once; the webhook is the backup (and the main path for invoice and
advertiser payments). Duplicate or late webhooks change nothing (idempotent). Full step-by-step
flow: [PAYMENT_GATEWAY_FLOW.md](PAYMENT_GATEWAY_FLOW.md).

**Set up (live).**
1. Razorpay dashboard › Settings › API keys › generate live keys → `RAZORPAY_KEY_ID` (`rzp_live_…`) and `RAZORPAY_KEY_SECRET`.
2. Settings › Webhooks › Add: URL `https://<domain>/api/v1/webhooks/razorpay`, a strong secret → `RAZORPAY_WEBHOOK_SECRET`, events `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed`.
3. Restart the API. On Hostinger, add the three variables under the Node.js app's environment variables and redeploy/restart.

Without the three keys the API uses a built-in simulator (payments succeed instantly, no money moves); production refuses to start without them. The page security headers allow Razorpay Checkout both in `infra/nginx/web.conf` and in the API (`bootstrap.ts`), which covers pages served by `server.js`.

**Test.** In test mode, pay with Razorpay's test card or UPI `success@razorpay`; the payment must
turn "captured" within seconds of the webhook. Then Admin › Reconciliation › run for today: no
mismatches.

**Reconciliation.** `reconciliation.daily` compares the previous day's Razorpay payments with both
books (business and registration). Mismatches (missing locally, missing at the gateway, amount or
status mismatch) appear in Admin › Reconciliation. Settlement (payout) matching is not built.

**Offline payments** (NEFT, cheque, cash) are recorded by the company or Finance and verified by a
second person (maker-checker). Bank statements can be imported as CSV for matching.

## SMS (DLT)

Indian commercial SMS must use DLT-registered templates and sender ids.

1. Register the entity, the header (`SMS_SENDER_ID`, e.g. `BIJLWL`) and every SMS template on a DLT portal (Jio, Vodafone Idea, Airtel…). Template text must match Admin › Message templates exactly, with variables as `{#var#}`.
2. Enter each DLT template id in Admin › Message templates (SMS variant).
3. Choose a gateway that accepts an HTTP send call (most Indian gateways do) and set `SMS_PROVIDER=http` and `SMS_HTTP_URL`, e.g. `https://api.gateway.in/send?apikey=KEY&to={to}&message={message}&dlt_template_id={templateId}&sender={sender}`. `{to}` is digits with country code and no `+`. Values are URL-encoded. With `SMS_HTTP_METHOD=POST` the same URL is called with POST.
4. If the gateway returns a message id in JSON, set `SMS_HTTP_ID_FIELD` (e.g. `data.id`) so delivery receipts can be matched.

**ANK SMS.** Set `SMS_PROVIDER=anksms` with the `ANK_SMS_*` variables (see [ENVIRONMENT.md](ENVIRONMENT.md)). Sign-in codes use `ANK_SMS_TEMPLATE`. Other notifications go by SMS only when their DLT template id is entered in Admin › Message templates; the rest are recorded as "no template" so no credits are spent on text the operator would reject.

With a real gateway set, `DEV_FIXED_OTP` is ignored and every sign-in needs the code from the SMS. To go back, set `SMS_PROVIDER=console`.

**Test.** Sign in with a real mobile number on staging; the code must arrive within 30 seconds.
A failed send appears in the notification delivery log with the gateway's status.

## WhatsApp (Meta Cloud API)

1. Meta Business Manager: verify the business, add a phone number to WhatsApp Business, create a system user with a permanent token (`whatsapp_business_messaging` permission).
2. Set `WHATSAPP_PROVIDER=meta`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`.
3. Create and get approval for each template used in Admin › Message templates (WhatsApp variant): same **name**, same **language code**, body parameters in the **same order**.
4. Channels are tried in priority order and stop at the first success, so a WhatsApp send that fails (for example an unapproved template) falls back to SMS or email. Users can mute channels for normal messages in their notification preferences; critical messages always go out.

## Delivery receipts (SMS and WhatsApp)

`POST https://<domain>/api/v1/webhooks/notifications/<provider>` with header
`X-Webhook-Token: <NOTIFICATION_WEBHOOK_TOKEN>` and JSON
`{ "providerMessageId": "...", "status": "DELIVERED" | "READ" | "FAILED", "error": "..." }`
(SMS ids are stored with an `sms-` prefix).
Providers send receipts in their own formats, so connect them through a small relay (or the
gateway's "custom webhook" template) that maps their payload to this shape. Without receipts,
messages stay "sent"; nothing else depends on them.

## Email (SMTP)

`EMAIL_PROVIDER=smtp`, `SMTP_URL=smtps://user:pass@host:465`, `EMAIL_FROM` on a domain with SPF,
DKIM and DMARC records. Used for staff invitations, password set and reset links, and receipts.
Any SMTP service works (Amazon SES, Zoho, Google Workspace, Brevo…).

## Browser push notifications

Generate the key pair once (`node apps/api/scripts/generate-vapid-keys.mjs`) and set
`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`. Users turn push on from their
notifications page. Keep the keys stable: new keys invalidate every subscription.

## File storage and scanning

- `STORAGE_DRIVER=mongo` keeps files in GridFS inside the same MongoDB database (current hosting); `s3` uses any S3-compatible private bucket with `infra/s3/cors.json`.
- Uploads go to a quarantine area, are checked by magic bytes and by ClamAV, and only then move to the clean area. With `SCANNER=clamav`, `clamd` must be reachable at `CLAMAV_HOST:CLAMAV_PORT` (freshclam keeps signatures current).

## Maps and location

No paid maps API is used: sites and providers are stored as latitude/longitude (with a "use my
location" button), and geography masters (states, districts, cities, PIN codes) live in the database.
