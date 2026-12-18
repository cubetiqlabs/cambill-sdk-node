import {
  CamBillError,
  Http,
  normalizeBaseUrl,
  type FetchLike,
  type RequestOptions,
} from "./http.js";
import { constructEvent, verifyWebhook } from "./webhooks.js";
import type {
  ActivityEvent,
  Coupon,
  CouponRedemption,
  CouponUpdate,
  CouponInput,
  Customer,
  CustomerInput,
  CustomerListParams,
  Invoice,
  InvoiceInput,
  ListParams,
  Page,
  PaymentIntent,
  PortalToken,
  PaymentIntentInput,
  PaymentIntentStatus,
  Price,
  PriceInput,
  PriceListParams,
  PriceUpdate,
  Product,
  ProductInput,
  Subscription,
  SubscriptionInput,
  SubscriptionListParams,
  SubscriptionUpgradeInput,
  SubscriptionUpgradePreview,
  TaxRate,
  TaxRateUpdate,
  TaxRateInput,
} from "./types.js";

export interface CamBillOptions {
  /** Your secret key: `khpay_test_…` for test mode, `khpay_live_…` for live. Keep it on your server. */
  apiKey: string;
  /** Defaults to https://cambill.cubis.tech. */
  baseUrl?: string;
  /** Per-attempt timeout in milliseconds (default 30000). */
  timeout?: number;
  /** Retries after a 429, a 5xx or a network error (default 2). */
  maxRetries?: number;
  fetch?: FetchLike;
  headers?: Record<string, string>;
}

type Opts = Pick<RequestOptions, "signal" | "idempotencyKey">;

/** CamBill's API, one method per endpoint. */
export class CamBill {
  readonly paymentIntents: PaymentIntents;
  readonly customers: Customers;
  readonly products: Products;
  readonly prices: Prices;
  readonly coupons: Coupons;
  readonly taxRates: TaxRates;
  readonly invoices: Invoices;
  readonly subscriptions: Subscriptions;
  readonly webhooks = { verify: verifyWebhook, constructEvent };

  constructor(options: CamBillOptions) {
    const apiKey = (options.apiKey ?? "").trim();
    if (!apiKey) throw new CamBillError("apiKey is required");
    if (!/^khpay_(test|live)_/.test(apiKey))
      throw new CamBillError(
        "apiKey must start with khpay_test_ or khpay_live_",
      );
    const http = new Http({
      baseUrl: normalizeBaseUrl(
        options.baseUrl ?? "https://cambill.cubis.tech",
      ),
      apiKey,
      timeout: options.timeout ?? 30_000,
      maxRetries: options.maxRetries ?? 2,
      fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
      headers: options.headers,
    });
    this.paymentIntents = new PaymentIntents(http);
    this.customers = new Customers(http);
    this.products = new Products(http);
    this.prices = new Prices(http);
    this.coupons = new Coupons(http);
    this.taxRates = new TaxRates(http);
    this.invoices = new Invoices(http);
    this.subscriptions = new Subscriptions(http);
  }
}

class Resource {
  constructor(protected readonly http: Http) {}
  protected get<T>(path: string, query?: object, o: Opts = {}) {
    return this.http.call<T>("GET", path, undefined, {
      ...o,
      query: query as RequestOptions["query"],
    });
  }
  protected post<T>(path: string, body?: unknown, o: Opts = {}) {
    return this.http.call<T>("POST", path, body, o);
  }
  protected put<T>(path: string, body: unknown, o: Opts = {}) {
    return this.http.call<T>("PUT", path, body, o);
  }
  protected del(path: string, o: Opts = {}) {
    return this.http.call<void>("DELETE", path, undefined, o);
  }
}

const id = (v: string): string => {
  if (!v || v === "." || v === ".." || /[/\\%\s\x00-\x1f\x7f]/.test(v)) {
    throw new CamBillError("Invalid resource id");
  }
  return encodeURIComponent(v);
};

class PaymentIntents extends Resource {
  /** Create a payment. The response has a `qr_string` for Bakong, or for `qr_method` (ABA QR and link are fetched from the bank first). */
  create(input: PaymentIntentInput, o?: Opts) {
    return this.post<PaymentIntent>("/v1/payment-intents", input, o);
  }
  retrieve(intentId: string, o?: Opts) {
    return this.get<PaymentIntent>(
      `/v1/payment-intents/${id(intentId)}`,
      undefined,
      o,
    );
  }
  /** Only `{ id, status }`: the cheap read for polling. It does not ask the bank; trust the webhook. */
  status(intentId: string, o?: Opts) {
    return this.get<PaymentIntentStatus>(
      `/v1/payment-intents/${id(intentId)}/status`,
      undefined,
      o,
    );
  }
}

class Customers extends Resource {
  create(input: CustomerInput, o?: Opts) {
    return this.post<Customer>("/v1/customers", input, o);
  }
  retrieve(customerId: string, o?: Opts) {
    return this.get<Customer>(`/v1/customers/${id(customerId)}`, undefined, o);
  }
  list(params: CustomerListParams = {}, o?: Opts) {
    return this.get<Page<Customer>>("/v1/customers", params, o);
  }
  update(customerId: string, input: CustomerInput, o?: Opts) {
    return this.put<Customer>(`/v1/customers/${id(customerId)}`, input, o);
  }
  /** Creates or replaces the customer's portal link (needs the `portal` feature). The link is returned once. */
  createPortalToken(customerId: string, o?: Opts) {
    return this.post<PortalToken>(
      `/v1/customers/${id(customerId)}/portal-token`,
      undefined,
      o,
    );
  }
  /** Ends the customer's portal access and signs them out. */
  revokePortalToken(customerId: string, o?: Opts) {
    return this.del(`/v1/customers/${id(customerId)}/portal-token`, o);
  }
  /** Erases their personal data; the id stays so invoices still read. */
  delete(customerId: string, o?: Opts) {
    return this.del(`/v1/customers/${id(customerId)}`, o);
  }
}

class Products extends Resource {
  create(input: ProductInput, o?: Opts) {
    return this.post<Product>("/v1/products", input, o);
  }
  retrieve(productId: string, o?: Opts) {
    return this.get<Product>(`/v1/products/${id(productId)}`, undefined, o);
  }
  list(params: ListParams & { active?: boolean } = {}, o?: Opts) {
    return this.get<Page<Product>>("/v1/products", params, o);
  }
  update(productId: string, input: ProductInput, o?: Opts) {
    return this.put<Product>(`/v1/products/${id(productId)}`, input, o);
  }
}

class Prices extends Resource {
  create(input: PriceInput, o?: Opts) {
    return this.post<Price>("/v1/prices", input, o);
  }
  retrieve(priceId: string, o?: Opts) {
    return this.get<Price>(`/v1/prices/${id(priceId)}`, undefined, o);
  }
  list(params: PriceListParams = {}, o?: Opts) {
    return this.get<Page<Price>>("/v1/prices", params, o);
  }
  /** Only `active`, `nickname` and `metadata` change; the amount is fixed. */
  update(priceId: string, input: PriceUpdate, o?: Opts) {
    return this.put<Price>(`/v1/prices/${id(priceId)}`, input, o);
  }
}

class Coupons extends Resource {
  create(input: CouponInput, o?: Opts) {
    return this.post<Coupon>("/v1/coupons", input, o);
  }
  retrieve(couponId: string, o?: Opts) {
    return this.get<Coupon>(`/v1/coupons/${id(couponId)}`, undefined, o);
  }
  list(params: ListParams & { active?: boolean } = {}, o?: Opts) {
    return this.get<Page<Coupon>>("/v1/coupons", params, o);
  }
  update(couponId: string, input: CouponUpdate, o?: Opts) {
    return this.put<Coupon>(`/v1/coupons/${id(couponId)}`, input, o);
  }
  /** The issued invoices that used the coupon, newest first. */
  redemptions(couponId: string, params: ListParams = {}, o?: Opts) {
    return this.get<Page<CouponRedemption>>(
      `/v1/coupons/${id(couponId)}/redemptions`,
      params,
      o,
    );
  }
}

class TaxRates extends Resource {
  create(input: TaxRateInput, o?: Opts) {
    return this.post<TaxRate>("/v1/tax_rates", input, o);
  }
  retrieve(rateId: string, o?: Opts) {
    return this.get<TaxRate>(`/v1/tax_rates/${id(rateId)}`, undefined, o);
  }
  list(params: ListParams & { active?: boolean } = {}, o?: Opts) {
    return this.get<Page<TaxRate>>("/v1/tax_rates", params, o);
  }
  update(rateId: string, input: TaxRateUpdate, o?: Opts) {
    return this.put<TaxRate>(`/v1/tax_rates/${id(rateId)}`, input, o);
  }
  /** Only a rate no invoice was charged with; a used one answers 409 (archive it). */
  delete(rateId: string, o?: Opts) {
    return this.del(`/v1/tax_rates/${id(rateId)}`, o);
  }
}

class Invoices extends Resource {
  /** A draft. Edit it freely; `finalize` issues it. */
  create(input: InvoiceInput, o?: Opts) {
    return this.post<Invoice>("/v1/invoices", input, o);
  }
  /** `expand: "customer"` includes the saved customer. */
  retrieve(invoiceId: string, params: { expand?: "customer" } = {}, o?: Opts) {
    return this.get<Invoice>(`/v1/invoices/${id(invoiceId)}`, params, o);
  }
  update(invoiceId: string, input: InvoiceInput, o?: Opts) {
    return this.put<Invoice>(`/v1/invoices/${id(invoiceId)}`, input, o);
  }
  /** Draft only: an issued invoice is voided. */
  delete(invoiceId: string, o?: Opts) {
    return this.del(`/v1/invoices/${id(invoiceId)}`, o);
  }
  /** Issue it: gives it a number and a link (`hosted_invoice_url`). */
  finalize(invoiceId: string, o?: Opts) {
    return this.post<Invoice>(
      `/v1/invoices/${id(invoiceId)}/finalize`,
      undefined,
      o,
    );
  }
  /** Put a coupon on an issued invoice that has no payment or discount yet. */
  applyCoupon(invoiceId: string, coupon: string, o?: Opts) {
    return this.post<Invoice>(
      `/v1/invoices/${id(invoiceId)}/apply-coupon`,
      { coupon },
      o,
    );
  }
  void(invoiceId: string, o?: Opts) {
    return this.post<Invoice>(
      `/v1/invoices/${id(invoiceId)}/void`,
      undefined,
      o,
    );
  }
  duplicate(invoiceId: string, o?: Opts) {
    return this.post<Invoice>(
      `/v1/invoices/${id(invoiceId)}/duplicate`,
      undefined,
      o,
    );
  }
  events(invoiceId: string, params: ListParams = {}, o?: Opts) {
    return this.get<Page<ActivityEvent>>(
      `/v1/invoices/${id(invoiceId)}/events`,
      params,
      o,
    );
  }
}

class Subscriptions extends Resource {
  /** Bills the customer by invoice each period; the first invoice is created now. */
  create(input: SubscriptionInput, o?: Opts) {
    return this.post<Subscription>("/v1/subscriptions", input, o);
  }
  retrieve(
    subscriptionId: string,
    params?: { expand?: SubscriptionListParams["expand"] },
    o?: Opts,
  ) {
    return this.get<Subscription>(
      `/v1/subscriptions/${id(subscriptionId)}`,
      params,
      o,
    );
  }
  /** Filter by `product_external_id` or `customer_external_id` to pull the subscriptions of one of your own plans or users. */
  list(params: SubscriptionListParams = {}, o?: Opts) {
    return this.get<Page<Subscription>>("/v1/subscriptions", params, o);
  }
  update(subscriptionId: string, input: SubscriptionInput, o?: Opts) {
    return this.put<Subscription>(
      `/v1/subscriptions/${id(subscriptionId)}`,
      input,
      o,
    );
  }
  pause(subscriptionId: string, o?: Opts) {
    return this.post<Subscription>(
      `/v1/subscriptions/${id(subscriptionId)}/pause`,
      undefined,
      o,
    );
  }
  resume(subscriptionId: string, o?: Opts) {
    return this.post<Subscription>(
      `/v1/subscriptions/${id(subscriptionId)}/resume`,
      undefined,
      o,
    );
  }
  cancel(
    subscriptionId: string,
    params: { at_period_end?: boolean } = {},
    o?: Opts,
  ) {
    return this.post<Subscription>(
      `/v1/subscriptions/${id(subscriptionId)}/cancel`,
      params,
      o,
    );
  }
  /** What `upgrade` would invoice now. Nothing is saved. */
  previewUpgrade(
    subscriptionId: string,
    input: SubscriptionUpgradeInput,
    o?: Opts,
  ) {
    return this.post<SubscriptionUpgradePreview>(
      `/v1/subscriptions/${id(subscriptionId)}/upgrade/preview`,
      input,
      o,
    );
  }
  /** Mid-period upgrade: invoices the difference (`pending_update.invoice`). The items change when it is paid. */
  upgrade(
    subscriptionId: string,
    input: SubscriptionUpgradeInput,
    o?: Opts,
  ) {
    return this.post<Subscription>(
      `/v1/subscriptions/${id(subscriptionId)}/upgrade`,
      input,
      o,
    );
  }
  /** Test mode only: bills the next period now, so you need not wait a month. */
  advance(subscriptionId: string, o?: Opts) {
    return this.post<Subscription>(
      `/v1/subscriptions/${id(subscriptionId)}/advance`,
      undefined,
      o,
    );
  }
}
