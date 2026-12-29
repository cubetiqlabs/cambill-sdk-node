# Changelog

## 0.16.0

- New webhook `invoice.payment_mismatch`: a payment arrived that the invoice could not take, such as an installment paid twice (refund it); typed in `CamBillEvent`.

## 0.15.1

- No changes to the SDK's code. This is the first version published automatically from its GitHub repository.

## 0.15.0

- **Reissue.** `paymentIntents.create({ external_id, reissue: true })` creates a new payment with the `external_id` of an expired one. Without `reissue` the API now answers `409 Payment Expired` instead of returning the expired payment.
- `PaymentIntent.reused` and `warning` say when a create returned a payment that already had the `external_id`.

## 0.14.0

- **Short links.** `Invoice.short_url` and `short_preview_url`, `PaymentIntent.short_receipt_url` and `PortalToken.short_link` hold short addresses when short links are on for the business.
- `Subscription` types what `expand` adds: `customer_details`, and each item's price details and `product`.
- The User-Agent reports the package's version.

## 0.13.0

- **Apply a coupon.** `invoices.applyCoupon(id, code)` puts a coupon on an issued invoice that has no payment yet. New webhook `invoice.updated`.
- **Invoice discount.** `invoices.create` and `invoices.update` take `discount` (`percent_bps` or `amount_off`, plus `name`) for a one-off discount without a coupon. Invoices return `discount`.

## 0.12.0

- **Open data in test mode.** `getOpenData({ mode: "test" })` and `listOpenDataDays({ mode: "test" })` read the sandbox's statistics. `OpenData.mode` says which.

## 0.11.0

- **Open data.** `getOpenData({ day? })` reads CamBill's public platform statistics (a daily snapshot, no API key); `listOpenDataDays()` lists the snapshots. Types: `OpenData`, `OpenDataOptions`.

## 0.10.0

- **QR on create.** `paymentIntents.create({ qr_method })` returns that method's QR (`bakong_khqr`, `abapay_khqr`, `aba_link`); `qr_error` says why when none could be had.

## 0.9.0

- **Customer portal (experimental).** `customers.createPortalToken(id)` returns the customer's permanent portal link once (a new one replaces the old); `customers.revokePortalToken(id)` ends access. Type: `PortalToken`.

## 0.8.0

- **Campaigns (experimental).** A payment made through a campaign page has `PaymentIntent.campaign_id`, in the API and in `payment_intent.succeeded`.

## 0.7.0

- **Receipt links.** `PaymentIntent.receipt_url` is the hosted receipt page, with a PDF download, to send your customer. It is set once the payment succeeded, in the API and in `payment_intent.succeeded`. Anyone with the link can view that receipt.

## 0.6.0

- **KHQR cards.** Turn any KHQR payload (such as a payment's `qr_string`) into the standard Bakong KHQR card with `GET /v1/khqr`. `khqrImageUrl(qrString, { format })` builds the image address and `renderKhqr(qrString)` downloads it (SVG text, or PNG bytes). Neither needs an API key.
- Components: `KhqrCard` in `@cubis/cambill/react` and `/vue`, and the `khqrCard` action in `/svelte`.

## 0.5.0

- **Mid-period upgrades.** `subscriptions.previewUpgrade(id, { items })` shows what is due; `subscriptions.upgrade(id, { items, proration_date })` invoices it, and the plan changes when it is paid. Pass the preview's `proration_date` so the invoice matches the preview.
- An upgrade invoice lists a credit for unused time and a charge for the time remaining for each item that changes. `InvoiceLine` has `proration`, and a credit's `unit_amount` and `amount` are **negative**: do not assume lines are positive.
- Types: `SubscriptionUpgradeInput`, `SubscriptionUpgradePreview` (with `lines`), `SubscriptionUpgradeData`; `Subscription.billed_items` and `pending_update`; `Invoice.upgrade_of`.
- New webhooks `subscription.upgraded` and `subscription.upgrade_unapplied`, typed in `CamBillEvent`.

## 0.4.0

- **Framework route handlers.** `@cubis/cambill/next`, `/remix` (also React Router 7) and `/tanstack-start` export `checkout(create)` and `webhook(handlers)`. `checkout` answers `{ id, client_secret }` for an amount your server decides. `webhook` verifies the raw body, runs the handler for `event.type` (typed), and answers 204, 400 or 500 so CamBill retries failures. `@cubis/cambill/server` is the same pair on plain `Request`/`Response` for Hono, Bun, Deno and Workers. The keys default to `CAMBILL_API_KEY` and `CAMBILL_WEBHOOK_SECRET`.
- Widget: `endpoint` (with `body`, `headers`) replaces `intent` and `secret`. The widget POSTs to your route and opens the payment it returns. Works in React, Vue, Svelte and `openCheckout`.
- `@cubis/cambill/react` is marked `"use client"`, so Next.js server components can import it.

## 0.3.3

- New webhook `invoice.overpaid`: a second payment arrived for an invoice already paid (refund it); typed in `CamBillEvent`.

## 0.3.2

- **Breaking (security):** `subscription.past_due` no longer carries `past_due_invoice.hosted_invoice_url`. The payer's link is a secret and webhook payloads are stored and retried; read it with `invoices.retrieve(past_due_invoice.id)`.
- `paymentIntents.create` takes `success_url` and `cancel_url` (origin must be listed in Checkout settings → Return origins); `PaymentIntent` returns them.
- Widget: `redirect` option (default on: follow the payment's `success_url`/`cancel_url`; `false` stays). `onSuccess` and `onExpired` receive `returnUrl`. Vue: `:redirect="false"`.

## 0.3.1

- Types match the API: `PaymentIntent` has `customer_id`, `description`, `metadata`, `bank_provider`, `bank_tx_id` and `receipt_no`; `Product`, `Price`, `Coupon` and `TaxRate` have `mode`.

## 0.3.0

- **Browser widget components**: `@cubis/cambill/react` (`CamBillCheckout`, `useCamBillCheckout`), `/vue`, `/svelte` (`camBillCheckout` action) and `/widget` (`loadCamBill`, `openCheckout`). `react`, `vue` and `svelte` are optional peer dependencies.
- `paymentIntents.status(id)`: only `{ id, status }` for polling, with its own larger rate budget. It does not ask the bank, so confirm with a webhook.

## 0.2.0

- **Typed webhook events.** `constructEvent` returns a `CamBillEvent` union: switch on `event.type` and `event.data` is typed (`SubscriptionEventData`, `Invoice`, ...). `constructEvent<T>` still works.
- **Subscription events carry the whole object**: `customer_details` (with your `external_id`), items with their price and product (`product.external_id`), the period, and `previous_attributes` on a change. New events `subscription.paused`, `.resumed`, `.renewed` and `.past_due`.
- **Pull subscriptions by your own ids**: `subscriptions.list({ product_external_id, customer_external_id, product, price, coupon, expand })`; `subscriptions.retrieve(id, { expand })`. (`retrieve`'s second argument is now the params; options moved to third.)
- Coupons: `code`, `min_subtotal`, `products`, `max_per_customer`, `first_time_only`, `starts_at`, and `coupon` on subscriptions (id or code).
- Tax rates: `update` takes `name`, `percent_bps`, `inclusive`; new `taxRates.delete`. Customers: `tax_id`; invoices: `customer_tax_id`.
- `coupons.redemptions(id)`.

## 0.1.0

First release: payment intents, customers, products, prices, coupons, tax rates, invoices and subscriptions; retries, idempotency keys, typed errors; webhook verification.
