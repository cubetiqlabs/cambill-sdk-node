import { afterEach, beforeEach, expect, test } from "bun:test"
import { loadCamBill, openCheckout } from "../src/widget/core.js"

// A tiny DOM: just what loadCamBill touches.
let scripts: any[]
let opened: any[]
beforeEach(() => {
  scripts = []
  opened = []
  ;(globalThis as any).window = globalThis
  ;(globalThis as any).document = {
    createElement: () => ({ remove() {} }),
    head: { appendChild: (s: any) => scripts.push(s) },
  }
})
afterEach(() => {
  delete (globalThis as any).window
  delete (globalThis as any).document
  delete (globalThis as any).CamBill
})
const fake = () => {
  ;(globalThis as any).CamBill = {
    version: "1",
    open: (o: any) => (opened.push(o), { close() {} }),
  }
}

test("without a browser it rejects instead of throwing at import", async () => {
  delete (globalThis as any).window
  await expect(loadCamBill("https://x.test")).rejects.toThrow("browser")
})

test("one script per page, and the options reach the loader", async () => {
  const a = loadCamBill("https://a.test/")
  const b = loadCamBill("https://a.test")
  expect(scripts.length).toBe(1)
  expect(scripts[0].src).toBe("https://a.test/widget/v1/loader.js")
  fake()
  scripts[0].onload()
  await Promise.all([a, b])
  await openCheckout({ intent: "i", secret: "s", flat: true })
  expect(opened[0]).toMatchObject({ intent: "i", flat: true })
})

test("a failed load can be retried", async () => {
  const a = loadCamBill("https://b.test")
  scripts[0].onerror()
  await expect(a).rejects.toThrow("could not be loaded")
  loadCamBill("https://b.test").catch(() => {})
  expect(scripts.length).toBe(2)

  // Missing global on onload also clears pending so retries work.
  const c = loadCamBill("https://c.test", "sha384-abc")
  expect(scripts[2].integrity).toBe("sha384-abc")
  expect(scripts[2].crossOrigin).toBe("anonymous")
  scripts[2].onload()
  await expect(c).rejects.toThrow("did not start")
  loadCamBill("https://c.test").catch(() => {})
  expect(scripts.length).toBe(4)
})

test("redirect: false reaches the loader, and success carries returnUrl", async () => {
  fake()
  let got: { returnUrl: string | null } | null = null
  await openCheckout({
    intent: "i",
    secret: "s",
    redirect: false,
    onSuccess: (e) => (got = e),
  })
  expect(opened[0].redirect).toBe(false)
  opened[0].onSuccess({ id: "i", status: "succeeded", returnUrl: null })
  expect(got).toEqual({ id: "i", status: "succeeded", returnUrl: null } as any)
})

test("endpoint: POSTs the body, then opens the payment it returns", async () => {
  fake()
  const sent: any[] = []
  const realFetch = globalThis.fetch
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    sent.push({ url, init })
    return new Response(JSON.stringify({ id: "pi_9", client_secret: "pi_9_secret" }))
  }) as any
  try {
    await openCheckout({ endpoint: "/api/cambill/checkout", body: { orderId: "1001" } })
    expect(sent[0].url).toBe("/api/cambill/checkout")
    expect(JSON.parse(sent[0].init.body)).toEqual({ orderId: "1001" })
    expect(opened[0]).toMatchObject({ intent: "pi_9", secret: "pi_9_secret" })

    globalThis.fetch = (async () => new Response("no", { status: 500 })) as any
    let err: any
    expect(await openCheckout({ endpoint: "/x", onError: (e) => (err = e) })).toBeNull()
    expect(err.code).toBe("endpoint_failed")
  } finally {
    globalThis.fetch = realFetch
  }
})

test("openCheckout passes integrity and version query to loadCamBill", async () => {
  const p = openCheckout(
    { intent: "pi_sri", secret: "sec", integrity: "sha384-pin123", version: "2026.12" },
    "https://sri.test"
  )
  expect(scripts.length).toBe(1)
  expect(scripts[0].src).toBe("https://sri.test/widget/v1/loader.js?v=2026.12")
  expect(scripts[0].integrity).toBe("sha384-pin123")
  expect(scripts[0].crossOrigin).toBe("anonymous")
  fake()
  scripts[0].onload()
  await p
  expect(opened[0].intent).toBe("pi_sri")
  expect((opened[0] as any).integrity).toBeUndefined()
  expect((opened[0] as any).version).toBeUndefined()
})
