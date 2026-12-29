/** The shapes the API returns and takes. Amounts are integers in the
 *  currency's minor unit (USD cents, KHR riel); times are RFC 3339 UTC strings.
 *  Hand-written to match backend/openapi/openapi.yaml, which a test keeps
 *  honest against the server. */

export type Currency = "USD" | "KHR";
export type Metadata = Record<string, string>;

export interface Page<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}
export interface ListParams {
  page?: number;
  limit?: number;
  /** Prefix search. */
  q?: string;
}

export interface PaymentIntentInput {
  /** Minor units: 1050 is $10.50. */
  amount: number;
  currency: Currency;
  /** Your own reference, such as an order number. Plain text, up to 30
   *  characters. Reusing an open or paid payment's returns that payment, with
   *  `reused` and `warning`; reusing an expired one's is a 409 without `reissue`. */
  external_id?: string;
  /** When `external_id` belongs to an expired payment, create a new one with it. */
  reissue?: boolean;
  /** Your own id for the customer. Up to 255 characters. */
  customer_id?: string;
  /** Shown to the payer. Up to 120 characters. */
  description?: string;
  /** Your own notes, never shown to the payer. Up to 500 characters. */
  metadata?: string;
  /** Minutes until it expires, 5 to 43200. Default 1440. */
  expires_in?: number;
  /** Return this method's QR with the payment (fetched from the bank first). Omitted: Bakong. */
  qr_method?: "bakong_khqr" | "abapay_khqr" | "aba_link";
  /** Where the payer returns after paying (hosted checkout and widget). Its
   *  origin must be listed in Checkout settings → Return origins. The payer
   *  arrives with only `?payment_intent=…`: check the status before fulfilling. */
  success_url?: string;
  /** Where the payer returns on cancel or expiry. Same rules as success_url. */
  cancel_url?: string;
}
export interface PaymentIntentStatus {
  id: string;
  status: PaymentIntent["status"];
}

export interface PaymentIntent {
  id: string;
  object: "payment_intent";
  mode: "test" | "live";
  amount: number;
  currency: Currency;
  status: "requires_payment_method" | "succeeded" | "expired";
  external_id: string;
  customer_id: string;
  description: string;
  /** The free text you sent on create. */
  metadata: string;
  /** The method that settled it; empty until paid. */
  bank_provider: string;
  /** The bank's reference; empty until paid. */
  bank_tx_id: string;
  /** Set when it settles, e.g. RC-20261120-D2KWSH3Q. */
  receipt_no?: string;
  /** The hosted receipt page, with a PDF download, to send your customer. Set once it succeeded. */
  receipt_url?: string;
  /** Short address for `receipt_url`, when short links are on. May appear just after the payment settles. */
  short_receipt_url?: string;
  /** The campaign a supporter paid through (experimental). */
  campaign_id?: string;
  success_url?: string;
  cancel_url?: string;
  client_secret?: string;
  payment_link?: string;
  /** On create, true when `external_id` was already used: nothing new was created. */
  reused?: boolean;
  /** On create, with `reused`: what happened, for a person to read. */
  warning?: string;
  /** A validated KHQR (Bakong, ABA QR or ABA payment link), present on create when available. */
  qr_string?: string;
  qr_method?: string;
  qr_expires_at?: string;
  /** On create, when `qr_method` was asked for but no QR could be had. */
  qr_error?: string;
  created_at: string;
  expires_at: string;
  settled_at: string | null;
}

export interface CustomerInput {
  /** Your own id for them. Unique. */
  external_id?: string;
  name?: string;
  email?: string;
  phone?: string;
  /** Their tax registration number (VAT TIN), printed on their invoices. */
  tax_id?: string;
  metadata?: Metadata;
}
export interface Customer {
  id: string;
  object: "customer";
  mode: "test" | "live";
  external_id: string;
  name: string;
  email: string;
  phone: string;
  tax_id: string;
  metadata: Metadata;
  created_at: string;
  updated_at: string;
}
export interface PortalToken {
  object: "portal_token";
  customer: string;
  active: boolean;
  prefix: string;
  /** Shown once, on creation. */
  token?: string;
  /** The customer's permanent portal link, shown once. */
  link?: string;
  /** A short address for `link`, when short links are on; it expires after 7 days. */
  short_link?: string;
  created_at: string | null;
  last_used_at: string | null;
  revoked_at: string | null;
}
export interface CustomerListParams extends ListParams {
  external_id?: string;
  email?: string;
}

export interface ProductInput {
  name: string;
  description?: string;
  external_id?: string;
  active?: boolean;
  metadata?: Metadata;
}
export interface Product {
  id: string;
  object: "product";
  mode: "test" | "live";
  /** The active prices. Only in the product list. */
  prices?: Price[];
  name: string;
  description: string;
  external_id: string;
  active: boolean;
  metadata: Metadata;
  created_at: string;
  updated_at: string;
}

export interface PriceInput {
  product: string;
  currency: Currency;
  unit_amount: number;
  type?: "one_time" | "recurring";
  interval?: "day" | "week" | "month" | "year";
  interval_count?: number;
  nickname?: string;
  metadata?: Metadata;
}
/** A price's amount never changes: create a new price and archive the old. */
export interface PriceUpdate {
  active?: boolean;
  nickname?: string;
  metadata?: Metadata;
}
export interface Price {
  id: string;
  object: "price";
  mode: "test" | "live";
  product: string;
  currency: Currency;
  unit_amount: number;
  type: "one_time" | "recurring";
  recurring: { interval: string; interval_count: number } | null;
  nickname: string;
  active: boolean;
  metadata: Metadata;
  created_at: string;
}
export interface PriceListParams extends ListParams {
  product?: string;
  type?: "one_time" | "recurring";
  active?: boolean;
}

export interface CouponInput {
  name: string;
  /** What you or a customer type to use it, 3 to 32 of A-Z 0-9 _ -. Stored in capitals, unique. */
  code?: string;
  /** 1000 = 10%. Give this or amount_off. */
  percent_bps?: number;
  amount_off?: number;
  currency?: Currency;
  duration?: "once" | "forever" | "repeating";
  duration_months?: number;
  max_redemptions?: number;
  redeem_by?: string;
  /** Minor units, needs `currency`: the invoice must reach it before discount. */
  min_subtotal?: number;
  /** Only lines for these products are discounted. */
  products?: string[];
  /** Needs a saved customer on the invoice. */
  max_per_customer?: number;
  first_time_only?: boolean;
  starts_at?: string;
}
export interface Coupon {
  id: string;
  object: "coupon";
  mode: "test" | "live";
  name: string;
  percent_bps: number;
  amount_off: number;
  currency: string;
  duration: string;
  duration_months: number;
  max_redemptions: number;
  times_redeemed: number;
  active: boolean;
  redeem_by: string | null;
  starts_at: string | null;
  code: string;
  min_subtotal: number;
  products: string[];
  max_per_customer: number;
  first_time_only: boolean;
  created_at: string;
}

export interface TaxRateInput {
  name: string;
  /** 1000 = 10%. Fixed once created. */
  percent_bps: number;
  /** The price already includes this tax. Fixed once created. */
  inclusive?: boolean;
  is_default?: boolean;
}
export interface TaxRate {
  id: string;
  object: "tax_rate";
  mode: "test" | "live";
  name: string;
  percent_bps: number;
  inclusive: boolean;
  active: boolean;
  is_default: boolean;
  created_at: string;
}

export interface InvoiceLineInput {
  description?: string;
  quantity: number;
  /** Leave out when you send a price. */
  unit_amount?: number;
  price?: string;
  /** Leave out for the default rate; [] for none. */
  tax_rates?: string[];
}
export interface InvoiceInput {
  external_id?: string;
  customer?: string;
  customer_external_id?: string;
  customer_name?: string;
  customer_email?: string;
  customer_phone?: string;
  /** Copied from the saved customer when you send `customer`. */
  customer_tax_id?: string;
  currency: Currency;
  lines: InvoiceLineInput[];
  /** A coupon id or code. It must qualify now; it is used up when the invoice is issued. */
  coupon?: string;
  /** A one-off discount before tax: percent_bps or amount_off, not both, not with coupon. Drafts only. */
  discount?: InvoiceDiscount;
  memo?: string;
  due_in_days?: number;
  /** A built-in schedule. Send this or `terms`, not both. Omit for one payment in full. */
  payment_terms?:
    | "due_on_receipt"
    | "net_15"
    | "net_30"
    | "net_60"
    | "deposit_50"
    | "split_25_25_50"
    | (string & {}); // or a saved template id (ptt_...)
  /** Installments: `bps` must add up to exactly 10000, the last takes any rounding remainder. Not for subscription or upgrade invoices. */
  terms?: InvoiceTerm[];
  metadata?: Metadata;
}
export interface InvoiceTerm {
  label: string;
  /** Share of the total in hundredths of a percent (2500 = 25%). */
  bps: number;
  /** Days after issue; never earlier than the installment before. */
  due_in_days?: number;
}
export interface InvoiceLine {
  description: string;
  quantity: number;
  /** Negative, like `amount`, on an upgrade invoice's credit line. */
  unit_amount: number;
  amount: number;
  price_id?: string;
  /** An upgrade invoice's line for part of a period: unused time credited, or time remaining charged. */
  proration?: boolean;
  /** Set when the line bills a recurring price. */
  recurring?: {
    interval: "day" | "week" | "month" | "year";
    interval_count: number;
  };
  discount?: number;
  taxes?: {
    id: string;
    name: string;
    percent_bps: number;
    inclusive: boolean;
    amount: number;
  }[];
}
export interface Invoice {
  id: string;
  object: "invoice";
  /** The subscription this invoice bills, if any. */
  subscription?: string;
  /** The subscription this invoice upgrades mid-period, if any. */
  upgrade_of?: string;
  /** The billed period, for a subscription's invoice. `period_end` is when the next period starts. */
  period_start?: string | null;
  period_end?: string | null;
  mode: "test" | "live";
  /** INV-000123, given when issued. */
  number: string;
  status: "draft" | "open" | "paid" | "void";
  currency: Currency;
  /** Paid so far, in minor units. Below `total` while installments remain. */
  amount_paid: number;
  amount_due: number;
  /** The payment schedule; empty when the invoice is paid in one payment. */
  terms: (Required<InvoiceTerm> & {
    amount: number;
    due_at: string | null;
    paid: boolean;
  })[];
  subtotal: number;
  discount_total: number;
  tax_total: number;
  /** subtotal - discount_total + exclusive tax */
  total: number;
  tax_breakdown: {
    id: string;
    name: string;
    percent_bps: number;
    inclusive: boolean;
    taxable: number;
    amount: number;
  }[];
  coupon: { id: string; name: string; code: string } | null;
  discount: InvoiceDiscount | null;
  tax_id: string;
  lines: InvoiceLine[];
  memo: string;
  metadata: Metadata;
  customer_id: string;
  customer?: Customer | { id: string; deleted: true } | null;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  customer_tax_id: string;
  external_id: string;
  /** The payer's page: send this to your customer. Present once issued. */
  hosted_invoice_url?: string;
  /** A draft's read-only preview page (24 hours; gone once issued). */
  preview_url?: string;
  /** Short address for `hosted_invoice_url`, when short links are on. */
  short_url?: string;
  /** Short address for `preview_url`; expires with it. */
  short_preview_url?: string;
  payment_intent_id: string;
  suspended: boolean;
  reports: number;
  created_at: string;
  due_at: string | null;
  finalized_at: string | null;
  paid_at: string | null;
}
export interface ActivityEvent {
  id: string;
  source: "invoice" | "payment";
  type: string;
  actor_type?: string;
  details?: Record<string, unknown>;
  created_at: string;
}

export interface SubscriptionInput {
  customer?: string;
  customer_external_id?: string;
  items?: { price: string; quantity: number }[];
  days_until_due?: number;
  auto_issue?: boolean;
  cancel_at_period_end?: boolean;
  /** On create: when it starts (default now). Future (up to a year) bills nothing until then; past backdates the first period, which must still be running. */
  start_date?: string;
  /** A coupon id or code: discounts the periods its duration covers; used up once, by the first invoice. */
  coupon?: string;
  metadata?: Metadata;
}
export interface Subscription {
  id: string;
  object: "subscription";
  mode: "test" | "live";
  customer: string;
  /** With `expand: "customer"`, and in webhooks. */
  customer_details?: SubscriptionCustomerDetails;
  /** The discount on this subscription, if any. */
  coupon: {
    id: string;
    name: string;
    code: string;
    duration: "once" | "forever" | "repeating";
    duration_months: number;
  } | null;
  status: "active" | "paused" | "canceled";
  /** With `expand: "items"`, and in webhooks, each item also has its price details and product. */
  items: ({ price: string; quantity: number } & Partial<SubscriptionItemDetails>)[];
  /** What the current period was billed for. `items` runs ahead of it after an update, so grant access from this. */
  billed_items: { price: string; quantity: number }[];
  /** An upgrade waiting to be paid. */
  pending_update: {
    items: { price: string; quantity: number }[];
    expires_at: string;
    invoice: { id: string; number: string; status: string; total: number };
  } | null;
  currency: Currency;
  interval: string;
  interval_count: number;
  current_period_start: string | null;
  current_period_end: string | null;
  next_invoice_at: string | null;
  days_until_due: number;
  auto_issue: boolean;
  cancel_at_period_end: boolean;
  latest_invoice: {
    id: string;
    number: string;
    status: string;
    total: number;
  } | null;
  past_due: boolean;
  last_error: string;
  metadata: Metadata;
  created_at: string;
  canceled_at: string | null;
  /** On a change event: the old value of each field that changed. */
  previous_attributes?: Record<string, unknown>;
}
/** What `expand: "items"` adds to a subscription's item. */
export interface SubscriptionItemDetails {
  unit_amount: number;
  currency: string;
  interval: string;
  interval_count: number;
  nickname: string;
  /** The product, with the `external_id` you gave it: map it to your own plan. */
  product: { id: string; external_id: string; name: string };
}
export interface SubscriptionUpgradeInput {
  /** The subscription's full new list of items. */
  items: { price: string; quantity: number }[];
  /** The preview's `proration_date`: the invoice is then what was previewed. At most an hour old. */
  proration_date?: string;
}
/** What an upgrade would invoice now. */
export interface SubscriptionUpgradePreview {
  currency: Currency;
  /** Pass it to `upgrade`. */
  proration_date: string;
  /** Credits for unused time (negative), then charges for the time remaining. */
  lines: InvoiceLine[];
  tax_breakdown: Invoice["tax_breakdown"];
  items: { price: string; quantity: number }[];
  subtotal: number;
  discount_total: number;
  tax_total: number;
  total: number;
  period_start: string;
  period_end: string;
}
export interface SubscriptionListParams extends ListParams {
  /** A customer's CamBill id. */
  customer?: string;
  /** Your own id for the customer. */
  customer_external_id?: string;
  /** A product's CamBill id. */
  product?: string;
  /** Your own id for the product: the usual way to pull your subscriptions. */
  product_external_id?: string;
  price?: string;
  /** A coupon id or code. */
  coupon?: string;
  status?: "active" | "paused" | "canceled";
  /** The full shape webhooks carry: customer details, and items with their product. */
  expand?: "customer" | "items" | "customer,items";
}

/** A webhook event. `type` is like "invoice.paid"; `data` is that object. */
export interface WebhookEvent<T = unknown, K extends string = string> {
  /** Unique per event (evt_...). Use it to ignore a repeat delivery. */
  id: string;
  type: K;
  created_at: string;
  data: T;
}

/** Who a subscription is for, with your own id for them. */
export interface SubscriptionCustomerDetails {
  id: string;
  /** The `external_id` you gave the customer. */
  external_id: string;
  name: string;
  email: string;
  phone: string;
}

/** What a subscription event carries: the subscription, with what you need to act on it. */
export type SubscriptionEventData = Omit<Subscription, "items"> & {
  customer_details: SubscriptionCustomerDetails;
  items: ({ price: string; quantity: number } & SubscriptionItemDetails)[];
};

/** An upgrade invoice was paid: applied (`subscription.upgraded`), or too late
 *  to apply (`subscription.upgrade_unapplied`: refund it). */
export type SubscriptionUpgradeData = SubscriptionEventData & {
  upgrade_invoice: {
    id: string;
    number: string;
    total: number;
    currency: string;
  };
};

export type SubscriptionEventType =
  | "subscription.created"
  | "subscription.updated"
  | "subscription.paused"
  | "subscription.resumed"
  | "subscription.canceled"
  | "subscription.renewed";

/** One billing period's invoice was created. */
export type SubscriptionInvoiceCreatedData = SubscriptionEventData & {
  subscription: string;
  invoice: string;
  period_start: string;
  period_end: string;
  invoice_details: {
    id: string;
    status: string;
    total: number;
    currency: string;
    subtotal: number;
    discount_total: number;
    tax_total: number;
  };
};

/** An invoice of a subscription is overdue (sent once per invoice). The
 *  payer's link is never in a webhook: `invoices.retrieve(past_due_invoice.id)`
 *  returns `hosted_invoice_url`. */
export type SubscriptionPastDueData = SubscriptionEventData & {
  past_due_invoice: {
    id: string;
    number: string;
    total: number;
    currency: string;
    due_at: string | null;
  };
};

/**
 * Every event CamBill sends. Switch on `event.type` and `event.data` is typed:
 *
 *     switch (event.type) {
 *       case "subscription.renewed": event.data.customer_details.external_id
 *     }
 */
export type CamBillEvent =
  | WebhookEvent<
      PaymentIntent,
      "payment_intent.succeeded" | "payment_intent.expired"
    >
  | WebhookEvent<
      Invoice,
      "invoice.finalized" | "invoice.updated" | "invoice.paid" | "invoice.voided"
    >
  | WebhookEvent<
      Invoice & {
        installment: {
          payment_intent_id: string;
          installment: number;
          of: number;
          amount: number;
          amount_paid: number;
        };
      },
      "invoice.installment_paid"
    >
  | WebhookEvent<
      Invoice & {
        overpayment: {
          payment_intent_id: string;
          amount: number;
          currency: string;
        };
      },
      "invoice.overpaid"
    >
  | WebhookEvent<
      Invoice & {
        mismatch: {
          payment_intent_id: string;
          amount: number;
          currency: string;
        };
      },
      "invoice.payment_mismatch"
    >
  | WebhookEvent<Customer, "customer.created" | "customer.updated">
  | WebhookEvent<
      { id: string; object: "customer"; deleted: true },
      "customer.deleted"
    >
  | WebhookEvent<SubscriptionEventData, SubscriptionEventType>
  | WebhookEvent<SubscriptionInvoiceCreatedData, "subscription.invoice_created">
  | WebhookEvent<SubscriptionPastDueData, "subscription.past_due">
  | WebhookEvent<
      SubscriptionUpgradeData,
      "subscription.upgraded" | "subscription.upgrade_unapplied"
    >
  | WebhookEvent<Record<string, unknown>, "ping">;

export type CamBillEventType = CamBillEvent["type"];

export interface CouponUpdate {
  name?: string;
  active?: boolean;
  code?: string;
  min_subtotal?: number;
  products?: string[];
  max_per_customer?: number;
  first_time_only?: boolean;
  starts_at?: string;
  clear_starts_at?: boolean;
  /** 0 for no limit. Cannot go below the times it was used. */
  max_redemptions?: number;
  /** Must be in the future. */
  redeem_by?: string;
  clear_redeem_by?: boolean;
}

export interface CouponRedemption {
  invoice: string;
  number: string;
  status: "open" | "paid" | "void";
  customer_name: string;
  currency: string;
  /** Minor units taken off. */
  discount: number;
  total: number;
  redeemed_at: string | null;
}

/** Invoices keep the tax they charged, so a change applies to later invoices only. */
export interface TaxRateUpdate {
  name?: string;
  /** Two decimals: 1000 is 10%. */
  percent_bps?: number;
  inclusive?: boolean;
  active?: boolean;
  is_default?: boolean;
}

export interface InvoiceDiscount {
  name?: string;
  percent_bps?: number;
  amount_off?: number;
}
