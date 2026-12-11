import { expect, test } from "bun:test"
import { CamBillError, getOpenData, listOpenDataDays } from "../src/index.js"

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
const answer = (res: Response, seen: string[] = []) =>
  (async (url: any) => (seen.push(String(url)), res)) as unknown as typeof fetch

test("getOpenData reads the newest, or a named day", async () => {
  const seen: string[] = []
  const doc = await getOpenData({ fetch: answer(json({ day: "2026-12-11" }), seen) })
  expect(doc.day).toBe("2026-12-11")
  await getOpenData({ day: "2026-12-01", fetch: answer(json({}), seen) })
  expect(seen).toEqual(["https://cambill.cubis.tech/v1/opendata", "https://cambill.cubis.tech/v1/opendata?day=2026-12-01"])
})

test("mode is sent when asked for", async () => {
  const seen: string[] = []
  await getOpenData({ mode: "test", day: "2026-12-01", fetch: answer(json({}), seen) })
  await listOpenDataDays({ mode: "test", fetch: answer(json({ data: [] }), seen) })
  expect(seen).toEqual(["https://cambill.cubis.tech/v1/opendata?day=2026-12-01&mode=test", "https://cambill.cubis.tech/v1/opendata/days?mode=test"])
})

test("a bad day is refused before any request", () => {
  expect(() => getOpenData({ day: "yesterday" })).toThrow(CamBillError)
})

test("a problem document becomes a CamBillError", async () => {
  const err = await getOpenData({ fetch: answer(json({ title: "Not Found", detail: "none", trace_id: "t1" }, 404)) }).catch((e) => e)
  expect(err).toBeInstanceOf(CamBillError)
  expect(err.status).toBe(404)
  expect(err.traceId).toBe("t1")
})

test("listOpenDataDays returns the days", async () => {
  expect(await listOpenDataDays({ fetch: answer(json({ data: ["2026-12-11", "2026-12-10"] })) })).toEqual(["2026-12-11", "2026-12-10"])
})
