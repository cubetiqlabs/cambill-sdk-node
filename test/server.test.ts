import { expect, test } from "bun:test"
import { CamBill, signWebhook } from "../src/index.js"
import { checkout, webhook } from "../src/server.js"
import * as remix from "../src/remix.js"

const SECRET = "whsec_test"
const signed = async (event: object, secret = SECRET) => {
  const body = JSON.stringify(event)
  return new Request("https://shop.test/api/cambill/webhook", {
    method: "POST",
    body,
    headers: { "x-cambill-signature": await signWebhook(secret, Math.floor(Date.now() / 1000), body) },
  })
}
const paid = { id: "evt_1", type: "invoice.paid", created_at: "", data: { id: "inv_1" } }

test("webhook: a verified event runs its handler, typed, then 204", async () => {
  const seen: string[] = []
  const h = webhook(
    { "invoice.paid": (e) => void seen.push(e.data.id), "*": (e) => void seen.push(e.type) },
    { secret: SECRET },
  )
  const res = await h(await signed(paid))
  expect(res.status).toBe(204)
  expect(seen).toEqual(["inv_1", "invoice.paid"])
})

test("webhook: a bad signature is 400 and runs nothing", async () => {
  let ran = false
  const h = webhook({ "invoice.paid": () => void (ran = true) }, { secret: SECRET })
  expect((await h(await signed(paid, "whsec_other"))).status).toBe(400)
  expect(ran).toBe(false)
})

test("webhook: a throwing handler is 500, so CamBill retries", async () => {
  const h = webhook({ "invoice.paid": () => { throw new Error("db down") } }, { secret: SECRET })
  expect((await h(await signed(paid))).status).toBe(500)
})

test("webhook: an unhandled type is still accepted", async () => {
  expect((await webhook({}, { secret: SECRET })(await signed({ ...paid, type: "ping" }))).status).toBe(204)
})

test("webhook: no secret is a 500, never an accepted event", async () => {
  expect((await webhook({})(await signed(paid))).status).toBe(500)
})

const fakeApi = (status: number, body: object) => {
  const calls: any[] = []
  const cambill = new CamBill({
    apiKey: "khpay_test_x",
    maxRetries: 0,
    fetch: (async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) })
      return new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": status < 300 ? "application/json" : "application/problem+json" },
      })
    }) as any,
  })
  return { cambill, calls }
}
const post = (body: object = {}) =>
  new Request("https://shop.test/api/cambill/checkout", { method: "POST", body: JSON.stringify(body) })

test("checkout: creates what the server decides, answers only id and client_secret", async () => {
  const { cambill, calls } = fakeApi(201, { id: "pi_1", client_secret: "pi_1_secret_x", amount: 1050, metadata: "x" })
  const h = checkout(async (req) => {
    const { orderId } = await req.json()
    return { amount: 1050, currency: "USD", external_id: orderId }
  }, { cambill })
  const res = await h(post({ orderId: "1001", amount: 1 }))
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({ id: "pi_1", client_secret: "pi_1_secret_x" })
  expect(calls[0].body).toEqual({ amount: 1050, currency: "USD", external_id: "1001" })
})

test("checkout: null is 404, an API refusal keeps its status, GET is 405", async () => {
  const { cambill } = fakeApi(422, { title: "Invalid Amount", status: 422 })
  expect((await checkout(() => null, { cambill })(post())).status).toBe(404)
  const refused = await checkout(() => ({ amount: 0, currency: "USD" }), { cambill })(post())
  expect(refused.status).toBe(422)
  expect((await refused.json()).title).toBe("Invalid Amount")
  expect((await checkout(() => null, { cambill })(new Request("https://shop.test"))).status).toBe(405)
})

test("checkout: a missing key is a plain 500 with no detail", async () => {
  const res = await checkout(() => ({ amount: 100, currency: "USD" }))(post())
  expect(res.status).toBe(500)
  expect(await res.text()).not.toContain("khpay")
})

test("webhook: missing signature is 400, oversized body is 413, prototype keys are ignored", async () => {
  const h = webhook({ "invoice.paid": () => {} }, { secret: SECRET, maxBodyBytes: 64 })
  const missingSig = new Request("https://shop.test/api/cambill/webhook", { method: "POST", body: "{}" })
  expect((await h(missingSig)).status).toBe(400)

  const big = "x".repeat(128)
  const bigReq = new Request("https://shop.test/api/cambill/webhook", {
    method: "POST",
    body: big,
    headers: { "x-cambill-signature": await signWebhook(SECRET, Math.floor(Date.now() / 1000), big) },
  })
  expect((await h(bigReq)).status).toBe(413)

  const protoEvent = await signed({ id: "evt_p", type: "toString", created_at: "", data: {} })
  expect((await webhook({}, { secret: SECRET })(protoEvent)).status).toBe(204)
})

test("remix / tanstack-start adapters take { request }", async () => {
  const res = await remix.webhook({}, { secret: SECRET })({ request: await signed(paid) })
  expect(res.status).toBe(204)
})
