import { expect, test } from "bun:test"
import { CamBill, CamBillError, constructEvent, signWebhook, verifyWebhook } from "../src/index.js"

type Call = { url: string; init: RequestInit }

// A fetch that answers from a script and remembers what it was asked.
function script(...answers: (Response | Error)[]) {
  const calls: Call[] = []
  const fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    const next = answers[Math.min(calls.length - 1, answers.length - 1)]!
    if (next instanceof Error) throw next
    return next.clone()
  }) as typeof globalThis.fetch
  return { calls, fetch }
}
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } })
const problem = (status: number, title: string, detail: string, headers: Record<string, string> = {}) =>
  json({ title, status, detail, trace_id: "trace-1" }, status, { "content-type": "application/problem+json", ...headers })
const client = (fetch: typeof globalThis.fetch, extra = {}) =>
  new CamBill({ apiKey: "khpay_test_abc", baseUrl: "https://api.test/", fetch, maxRetries: 2, ...extra })
const header = (c: Call, name: string) => (c.init.headers as Record<string, string>)[name]

test("a key must look like a CamBill key", () => {
  expect(() => new CamBill({ apiKey: "" })).toThrow("apiKey is required")
  expect(() => new CamBill({ apiKey: "sk_live_x" })).toThrow("khpay_test_ or khpay_live_")
  expect(() => new CamBill({ apiKey: "khpay_test_x", baseUrl: "ftp://x" })).toThrow("http")
})

test("requests carry the key, JSON, and the right path, method and query", async () => {
  const { calls, fetch } = script(json({ data: [], total: 0, page: 1, limit: 20 }))
  await client(fetch).customers.list({ external_id: "u 1", email: undefined, limit: 5 })
  const c = calls[0]!
  expect(c.url).toBe("https://api.test/v1/customers?external_id=u+1&limit=5")
  expect(c.init.method).toBe("GET")
  expect(header(c, "x-api-key")).toBe("khpay_test_abc")
  expect(header(c, "idempotency-key")).toBeUndefined() // reads need none
})

test("a POST gets an idempotency key, the same one on every retry", async () => {
  const { calls, fetch } = script(problem(503, "Unavailable", "try again", { "retry-after": "0" }), json({ id: "inv_1" }, 201))
  const inv = await client(fetch).invoices.create({ currency: "USD", lines: [{ description: "x", quantity: 1, unit_amount: 100 }] })
  expect(inv.id).toBe("inv_1")
  expect(calls).toHaveLength(2)
  const [first, second] = [header(calls[0]!, "idempotency-key"), header(calls[1]!, "idempotency-key")]
  expect(first).toBeTruthy()
  expect(second).toBe(first)
  expect(JSON.parse(calls[0]!.init.body as string).currency).toBe("USD")
})

test("your own idempotency key is sent as given", async () => {
  const { calls, fetch } = script(json({ id: "cus_1" }, 201))
  await client(fetch).customers.create({ name: "Sok" }, { idempotencyKey: "signup-42" })
  expect(header(calls[0]!, "idempotency-key")).toBe("signup-42")
})

test("429 and 5xx are retried; 4xx is not", async () => {
  const retried = script(problem(429, "Too Many Requests", "slow", { "retry-after": "0" }), json({ id: "x" }))
  expect((await client(retried.fetch).invoices.retrieve("x")).id).toBe("x")
  expect(retried.calls).toHaveLength(2)

  const refused = script(problem(400, "Invalid", "bad"))
  await expect(client(refused.fetch).invoices.retrieve("x")).rejects.toThrow("bad")
  expect(refused.calls).toHaveLength(1)

  const down = script(problem(500, "Boom", "down", { "retry-after": "0" }))
  await expect(client(down.fetch).invoices.retrieve("x")).rejects.toMatchObject({ status: 500 })
  expect(down.calls).toHaveLength(3) // the call and two retries
})

test("errors carry what you need to report them", async () => {
  const { fetch } = script(problem(403, "Feature Not Enabled", "This feature is not enabled for your business."))
  const err = await client(fetch).customers.create({ name: "x" }).catch((e) => e)
  expect(err).toBeInstanceOf(CamBillError)
  expect(err).toMatchObject({ status: 403, title: "Feature Not Enabled", traceId: "trace-1", retryable: false })
  expect(err.message).toBe("This feature is not enabled for your business.")
})

test("a network failure is an error with status 0, and is retried", async () => {
  const { calls, fetch } = script(new Error("socket hang up"), json({ id: "x" }))
  expect((await client(fetch).prices.retrieve("x")).id).toBe("x")
  expect(calls).toHaveLength(2)
  const dead = script(new Error("offline"))
  await expect(client(dead.fetch, { maxRetries: 0 }).prices.retrieve("x")).rejects.toMatchObject({ status: 0, retryable: true })
})

test("a 204 answers undefined, and ids are validated and escaped", async () => {
  const { calls, fetch } = script(new Response(null, { status: 204 }))
  expect(await client(fetch).customers.delete("cus_1+2:3")).toBeUndefined()
  expect(calls[0]!.url).toBe("https://api.test/v1/customers/cus_1%2B2%3A3")
  expect(calls[0]!.init.method).toBe("DELETE")
  for (const bad of ["", ".", "..", "a/b", "a\\b", "a b", "a%2fb", "id\x00"]) {
    expect(() => client(fetch).customers.delete(bad)).toThrow("Invalid resource id")
  }
  expect(calls).toHaveLength(1)
})

test("the resources reach their endpoints", async () => {
  const { calls, fetch } = script(json({}))
  const c = client(fetch)
  await c.paymentIntents.create({ amount: 100, currency: "USD" })
  await c.paymentIntents.retrieve("pi_1")
  await c.paymentIntents.status("pi_1")
  await c.invoices.retrieve("inv_1", { expand: "customer" })
  await c.invoices.finalize("inv_1")
  await c.invoices.applyCoupon("inv_1", "LAUNCH10")
  await c.invoices.void("inv_1")
  await c.invoices.events("inv_1")
  await c.subscriptions.cancel("sub_1", { at_period_end: true })
  await c.subscriptions.advance("sub_1")
  await c.prices.update("price_1", { active: false })
  await c.taxRates.list({ active: true })
  expect(calls.map((x) => `${x.init.method} ${x.url.replace("https://api.test", "")}`)).toEqual([
    "POST /v1/payment-intents",
    "GET /v1/payment-intents/pi_1",
    "GET /v1/payment-intents/pi_1/status",
    "GET /v1/invoices/inv_1?expand=customer",
    "POST /v1/invoices/inv_1/finalize",
    "POST /v1/invoices/inv_1/apply-coupon",
    "POST /v1/invoices/inv_1/void",
    "GET /v1/invoices/inv_1/events",
    "POST /v1/subscriptions/sub_1/cancel",
    "POST /v1/subscriptions/sub_1/advance",
    "PUT /v1/prices/price_1",
    "GET /v1/tax_rates?active=true",
  ])
})

test("webhooks: a good signature verifies and parses", async () => {
  const body = JSON.stringify({ id: "evt_1", type: "invoice.paid", data: { id: "inv_1" } })
  const signature = await signWebhook("whsec_x", 1_700_000_000, body)
  await verifyWebhook({ payload: body, signature, secret: "whsec_x", now: 1_700_000_100 })
  const event = await constructEvent<{ id: string }>({ payload: new TextEncoder().encode(body), signature, secret: "whsec_x", now: 1_700_000_100 })
  expect(event.type).toBe("invoice.paid")
  expect(event.data.id).toBe("inv_1")
})

test("webhooks: wrong secret, edited body, old timestamp and junk are all refused", async () => {
  const body = '{"type":"invoice.paid"}'
  const signature = await signWebhook("whsec_x", 1_700_000_000, body)
  const now = 1_700_000_050
  await expect(verifyWebhook({ payload: body, signature, secret: "whsec_other", now })).rejects.toThrow("does not match")
  await expect(verifyWebhook({ payload: body + " ", signature, secret: "whsec_x", now })).rejects.toThrow("does not match")
  await expect(verifyWebhook({ payload: body, signature, secret: "whsec_x", now: 1_700_001_000 })).rejects.toThrow("window")
  await expect(verifyWebhook({ payload: body, signature: "garbage", secret: "whsec_x", now })).rejects.toThrow("malformed")
  await expect(verifyWebhook({ payload: body, signature: "", secret: "whsec_x", now })).rejects.toThrow("malformed")
  await expect(verifyWebhook({ payload: body, signature, secret: "", now })).rejects.toThrow("secret")
  await expect(verifyWebhook({ payload: body, signature, secret: "whsec_x", now, toleranceSeconds: -1 })).rejects.toThrow("toleranceSeconds")
  // Key rotation: second valid v1 verifies alongside an old invalid v1.
  const oldSig = signature.replace(/v1=([0-9a-f]{64})/, "v1=" + "0".repeat(64))
  await verifyWebhook({ payload: body, signature: `${oldSig},${signature.split(",")[1]}`, secret: "whsec_x", now })
})

test("webhooks: events are typed by their type, so a subscription event needs no cast", async () => {
  const data = {
    id: "sub_1",
    status: "active",
    customer_details: { id: "cus_1", external_id: "crm-77", name: "Dara", email: "d@example.com", phone: "" },
    items: [{ price: "price_1", quantity: 1, unit_amount: 900, currency: "USD", interval: "month", interval_count: 1, nickname: "", product: { id: "prod_1", external_id: "plan_hosting", name: "Hosting" } }],
    previous_attributes: { status: "paused" },
  }
  const body = JSON.stringify({ id: "evt_2", type: "subscription.resumed", created_at: "2027-01-01T00:00:00Z", data })
  const signature = await signWebhook("whsec_x", 1_700_000_000, body)
  const event = await constructEvent({ payload: body, signature, secret: "whsec_x", now: 1_700_000_100 })
  if (event.type === "subscription.resumed") {
    // These reads only compile because the event is narrowed by its type.
    expect(event.data.customer_details.external_id).toBe("crm-77")
    expect(event.data.items[0]!.product.external_id).toBe("plan_hosting")
    expect(event.data.previous_attributes).toEqual({ status: "paused" })
  } else {
    throw new Error("the event should have been a subscription.resumed")
  }
})

test("subscriptions can be pulled by your own ids", async () => {
  const { calls, fetch } = script(json({ data: [], total: 0, page: 1, limit: 20 }), json({ id: "sub_1" }))
  const cb = client(fetch)
  await cb.subscriptions.list({ product_external_id: "plan_hosting", customer_external_id: "crm-77", expand: "customer,items", status: "active" })
  await cb.subscriptions.retrieve("sub_1", { expand: "items" })
  const q = new URL(calls[0]!.url).searchParams
  expect(q.get("product_external_id")).toBe("plan_hosting")
  expect(q.get("customer_external_id")).toBe("crm-77")
  expect(q.get("expand")).toBe("customer,items")
  expect(new URL(calls[1]!.url).searchParams.get("expand")).toBe("items")
})

test("portal links are created and revoked per customer", async () => {
  const { calls, fetch } = script(json({ object: "portal_token", link: "https://x/portal/t" }), new Response(null, { status: 204 }))
  const c = client(fetch)
  const made = await c.customers.createPortalToken("cus_1")
  await c.customers.revokePortalToken("cus_1")
  expect(made.link).toBe("https://x/portal/t")
  expect(calls.map((x) => `${x.init.method} ${x.url}`)).toEqual([
    "POST https://api.test/v1/customers/cus_1/portal-token",
    "DELETE https://api.test/v1/customers/cus_1/portal-token",
  ])
})

test("create sends reissue and reads reused and warning", async () => {
  const { calls, fetch } = script(json({ id: "pi_1", reused: true, warning: "already used" }))
  const pi = await client(fetch).paymentIntents.create({ amount: 100, currency: "USD", external_id: "order_1", reissue: true })
  expect(JSON.parse(String(calls[0]!.init.body)).reissue).toBe(true)
  expect(pi.reused).toBe(true)
  expect(pi.warning).toBe("already used")
})

test("create sends qr_method and reads qr_error", async () => {
  const { calls, fetch } = script(json({ id: "pi_1", qr_error: "not enabled" }))
  const pi = await client(fetch).paymentIntents.create({ amount: 100, currency: "USD", qr_method: "aba_link" })
  expect(JSON.parse(String(calls[0]!.init.body)).qr_method).toBe("aba_link")
  expect(pi.qr_error).toBe("not enabled")
})
