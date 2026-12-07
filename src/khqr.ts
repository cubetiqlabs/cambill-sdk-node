/** KHQR cards drawn by CamBill's `GET /v1/khqr`: any KHQR payload in, the
 *  standard Bakong card out. No API key, so all of this is safe in a browser. */

import { CamBillError, type FetchLike, type ProblemBody } from "./http.js"

const DEFAULT_BASE = "https://cambill.cubis.tech"

export interface KhqrImageOptions {
  /** CamBill's address; leave unset unless you run your own. */
  base?: string
  /** svg (default, 300×450) or png (600×900). */
  format?: "svg" | "png"
}

/** The card's image address, for an `<img src>`, an email or a chat message.
 *  The payload travels in the URL. */
export function khqrImageUrl(qrString: string, options: KhqrImageOptions = {}): string {
  if (!qrString) throw new CamBillError("qrString is required")
  const base = (options.base ?? DEFAULT_BASE).replace(/\/+$/, "")
  const format = options.format === "png" ? "&format=png" : ""
  return `${base}/v1/khqr?qr_string=${encodeURIComponent(qrString)}${format}`
}

export interface RenderKhqrOptions extends KhqrImageOptions {
  fetch?: FetchLike
  /** Aborts the call; without it the call gives up after 15 s. */
  signal?: AbortSignal
}

/** Downloads the card: SVG as text, PNG as bytes. */
export function renderKhqr(qrString: string, options?: RenderKhqrOptions & { format?: "svg" }): Promise<string>
export function renderKhqr(qrString: string, options: RenderKhqrOptions & { format: "png" }): Promise<Uint8Array>
export async function renderKhqr(qrString: string, options: RenderKhqrOptions = {}): Promise<string | Uint8Array> {
  const url = khqrImageUrl(qrString, options)
  const get = options.fetch ?? globalThis.fetch
  let response: Response
  let body: ArrayBuffer
  try {
    response = await get(url, { signal: options.signal ?? AbortSignal.timeout(15_000) })
    body = await response.arrayBuffer()
  } catch (cause) {
    throw new CamBillError(`CamBill request failed: ${(cause as Error)?.message ?? "network error"}`, { cause })
  }
  if (!response.ok) {
    let problem: ProblemBody = {}
    try {
      problem = JSON.parse(new TextDecoder().decode(body))
    } catch {
      // not a problem document (a proxy's error page)
    }
    const retryAfter = Number(response.headers.get("retry-after"))
    throw new CamBillError(problem.detail || problem.title || `CamBill returned HTTP ${response.status}`, {
      status: response.status,
      title: problem.title,
      traceId: problem.trace_id,
      ...(retryAfter > 0 ? { retryAfter } : {}),
    })
  }
  return options.format === "png" ? new Uint8Array(body) : new TextDecoder().decode(body)
}

export interface KhqrCardOptions extends KhqrImageOptions {
  /** The KHQR payload to draw. */
  qrString: string
  /** In px (default 300); the height is 1.5 times it. */
  width?: number
  alt?: string
}

/** The `<img>` attributes behind every framework's KhqrCard. */
export function khqrImageProps({ qrString, width = 300, alt = "KHQR payment code", ...url }: KhqrCardOptions) {
  return { src: khqrImageUrl(qrString, url), alt, width, height: width * 1.5 }
}
