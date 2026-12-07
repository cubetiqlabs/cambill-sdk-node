import { expect, test } from "bun:test"
import { CamBillError, khqrImageUrl, renderKhqr } from "../src/index.js"
import { khqrImageProps } from "../src/khqr.js"

const qr = "0002 ហាង&=#+%"
const answer = (res: Response, seen: string[] = []) =>
  (async (url: any) => (seen.push(String(url)), res)) as unknown as typeof fetch

test("the URL carries the payload exactly", () => {
  const url = new URL(khqrImageUrl(qr))
  expect(url.origin + url.pathname).toBe("https://cambill.cubis.tech/v1/khqr")
  expect(url.searchParams.get("qr_string")).toBe(qr)
  expect([...url.searchParams.keys()]).toEqual(["qr_string"])
  const png = new URL(khqrImageUrl(qr, { base: "http://localhost:3000/", format: "png" }))
  expect(png.origin).toBe("http://localhost:3000")
  expect(png.searchParams.get("format")).toBe("png")
})

test("an empty payload is refused before any request", () => {
  expect(() => khqrImageUrl("")).toThrow(CamBillError)
})

test("renderKhqr returns SVG text, or PNG bytes", async () => {
  const seen: string[] = []
  expect(await renderKhqr(qr, { fetch: answer(new Response("<svg/>"), seen) })).toBe("<svg/>")
  expect(seen[0]).toBe(khqrImageUrl(qr))
  const png = await renderKhqr(qr, { format: "png", fetch: answer(new Response(new Uint8Array([1, 2]))) })
  expect(png).toEqual(new Uint8Array([1, 2]))
})

test("a problem document becomes a CamBillError", async () => {
  const res = new Response(
    JSON.stringify({ title: "Invalid KHQR", detail: "qr_string: KHQR checksum is invalid.", trace_id: "abc" }),
    { status: 400 },
  )
  const err: any = await renderKhqr(qr, { fetch: answer(res) }).catch((e) => e)
  expect(err).toBeInstanceOf(CamBillError)
  expect([err.status, err.title, err.traceId, err.message]).toEqual([400, "Invalid KHQR", "abc", "qr_string: KHQR checksum is invalid."])
})

test("a network failure is retryable", async () => {
  const err: any = await renderKhqr(qr, {
    fetch: (async () => { throw new Error("offline") }) as unknown as typeof fetch,
  }).catch((e) => e)
  expect([err.status, err.retryable]).toEqual([0, true])
})

test("the components share one 2:3 image", () => {
  expect(khqrImageProps({ qrString: qr })).toEqual({ src: khqrImageUrl(qr), alt: "KHQR payment code", width: 300, height: 450 })
  expect(khqrImageProps({ qrString: qr, width: 200, alt: "Pay" })).toMatchObject({ width: 200, height: 300, alt: "Pay" })
})
