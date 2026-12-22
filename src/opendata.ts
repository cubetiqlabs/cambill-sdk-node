/** CamBill's open data: platform-wide statistics, one frozen snapshot a day
 *  (`GET /v1/opendata`). No API key. Money is in minor units, dates are UTC. */

import { CamBillError, type FetchLike, type ProblemBody } from "./http.js"

const DEFAULT_BASE = "https://cambill.cubis.tech"

export type OpenDataMode = "live" | "test"

export interface OpenData {
  mode: OpenDataMode
  /** The snapshot's day, YYYY-MM-DD (UTC). */
  day: string
  /** Figures stop at 00:00 UTC of this day. */
  through: string
  generated_at: string
  window_days: number
  merchants: { total: number; verified: number; new_30d: number }
  payments: { settled: number; settled_30d: number; created_30d: number; success_rate_bps_30d: number }
  invoices: { issued_30d: number; paid_30d: number }
  active_subscriptions: number
  volume: { currency: string; payments: number; amount: number; amount_30d: number }[]
  daily: { date: string; payments: number; invoices_issued: number; invoices_paid: number }[]
  daily_volume: { date: string; currency: string; payments: number; amount: number }[]
  methods: { method: string; payments: number }[]
  merchant_growth: { week: string; new: number }[]
  /** True when money is left out because there are too few merchants have settled a payment. */
  volume_withheld?: boolean
  /** Merchants that have settled a payment in the mode (a count; money is shown from 5). */
  settling_merchants?: number
  /** AI apps connected through MCP; absent from older snapshots. Counts only. */
  agents?: {
    /** True when fewer than 5 people have connected an app. */
    withheld?: boolean
    connections: number
    new_30d: number
    requests_30d: number
    tool_calls_30d: number
    errors_30d: number
    tools: { tool: string; calls: number }[]
    daily: { date: string; requests: number; tool_calls: number; errors: number }[]
  }
}

export interface OpenDataOptions {
  /** A past snapshot's day (`YYYY-MM-DD`); the newest when unset. */
  day?: string
  /** `live` (default) or the sandbox's `test` statistics. */
  mode?: OpenDataMode
  base?: string
  fetch?: FetchLike
  signal?: AbortSignal
}

async function read<T>(path: string, options: OpenDataOptions): Promise<T> {
  const base = (options.base ?? DEFAULT_BASE).replace(/\/+$/, "")
  const get = options.fetch ?? globalThis.fetch
  let response: Response
  let text: string
  try {
    response = await get(`${base}${path}`, { signal: options.signal ?? AbortSignal.timeout(15_000) })
    text = await response.text()
  } catch (cause) {
    throw new CamBillError(`CamBill request failed: ${(cause as Error)?.message ?? "network error"}`, { cause })
  }
  let body: unknown = {}
  try {
    body = JSON.parse(text)
  } catch {
    // not JSON (a proxy's error page)
  }
  if (!response.ok) {
    const problem = body as ProblemBody
    const retryAfter = Number(response.headers.get("retry-after"))
    throw new CamBillError(problem.detail || problem.title || `CamBill returned HTTP ${response.status}`, {
      status: response.status,
      title: problem.title,
      traceId: problem.trace_id,
      ...(retryAfter > 0 ? { retryAfter } : {}),
    })
  }
  return body as T
}

/** The newest snapshot, or the one for `options.day`. */
export function getOpenData(options: OpenDataOptions = {}): Promise<OpenData> {
  if (options.day !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(options.day)) {
    throw new CamBillError("day must be YYYY-MM-DD")
  }
  const query = new URLSearchParams()
  if (options.day) query.set("day", options.day)
  if (options.mode) query.set("mode", options.mode)
  const q = query.toString()
  return read<OpenData>(`/v1/opendata${q ? `?${q}` : ""}`, options)
}

/** The days that have a snapshot, newest first. */
export async function listOpenDataDays(options: Omit<OpenDataOptions, "day"> = {}): Promise<string[]> {
  const q = options.mode ? `?mode=${options.mode}` : ""
  return (await read<{ data: string[] }>(`/v1/opendata/days${q}`, options)).data
}
