/** Browser side of the checkout widget. No secret keys here: pass the payment
 *  intent id and client_secret your server got from `payments.create`. */

export interface CheckoutOptions {
  /** The payment's id and client_secret. Or leave both out and set `endpoint`. */
  intent?: string
  secret?: string
  /** Your server route that answers `{ id, client_secret }` (for example one
   *  made with `checkout()` from `@cubis/cambill/next`). It is POSTed `body`
   *  as JSON, with your cookies, when the checkout opens. */
  endpoint?: string
  body?: unknown
  headers?: Record<string, string>
  /** modal (default), sheet, bottom or inline. A container forces inline. */
  layout?: "modal" | "sheet" | "bottom" | "inline"
  container?: string | HTMLElement
  width?: number
  height?: number
  compact?: boolean
  flat?: boolean
  footer?: "center"
  overlay?: string
  closeColor?: string
  confirmClose?: boolean
  /** true waits 3 s after success; a number is seconds (0 to 60). Also the
   *  wait before following the payment's success_url (default 3 s). */
  autoClose?: boolean | number
  /** The page follows the payment's success_url (after success) or cancel_url
   *  (on expiry) unless this is false. Only URLs set when the intent was
   *  created, on an origin listed in Checkout settings, are ever used. */
  redirect?: boolean
  /** Optional Subresource Integrity hash (e.g. `sha384-…`) for `loader.js`. */
  integrity?: string
  /** Optional version query (`?v=…`) to pin an immutable `loader.js` release. */
  version?: string
  onReady?: () => void
  /** `returnUrl` is where the page is about to go (or null). The payment is
   *  confirmed by your server (status API or webhook), never by this event. */
  onSuccess?: (e: { id: string; status: string; returnUrl: string | null }) => void
  onExpired?: (e: { id: string; returnUrl: string | null }) => void
  onError?: (e: { code: string; message: string }) => void
  onClose?: () => void
}

export interface CheckoutHandle {
  close(): void
}

interface Loader {
  version: string
  open(options: CheckoutOptions): CheckoutHandle | null
}

const DEFAULT_BASE = "https://cambill.cubis.tech"
const pending = new Map<string, Promise<Loader>>()

/** Loads the loader once per page and base URL. The server revalidates it on
 *  every load, so a new release is picked up without a code change. */
export function loadCamBill(
  base: string = DEFAULT_BASE,
  integrity?: string,
  version?: string,
): Promise<Loader> {
  const w = typeof window === "undefined" ? undefined : (window as any)
  if (!w) return Promise.reject(new Error("CamBill widget needs a browser"))
  if (w.CamBill?.open) return Promise.resolve(w.CamBill as Loader)
  const url =
    base.replace(/\/+$/, "") +
    "/widget/v1/loader.js" +
    (version ? "?v=" + encodeURIComponent(version) : "")
  let p = pending.get(url)
  if (!p) {
    p = new Promise<Loader>((resolve, reject) => {
      const s = document.createElement("script")
      s.src = url
      s.async = true
      if (integrity) {
        s.integrity = integrity
        s.crossOrigin = "anonymous"
      }
      const fail = (msg: string) => {
        s.remove()
        pending.delete(url) // allow a retry
        reject(new Error(msg))
      }
      s.onload = () =>
        w.CamBill?.open
          ? resolve(w.CamBill as Loader)
          : fail("CamBill loader did not start")
      s.onerror = () => fail("CamBill loader could not be loaded")
      document.head.appendChild(s)
    })
    pending.set(url, p)
  }
  return p
}

/** Opens a checkout. Resolves to a handle, or null when the loader refused the
 *  options (it reports why through `onError`). `base` is for tests. */
export async function openCheckout(
  options: CheckoutOptions,
  base?: string
): Promise<CheckoutHandle | null> {
  const { integrity, version, ...openOptions } = options
  const loader = loadCamBill(base, integrity, version)
  if (openOptions.endpoint && !(openOptions.intent && openOptions.secret)) {
    let pay: { id?: string; client_secret?: string }
    try {
      const res = await fetch(openOptions.endpoint, {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json", ...openOptions.headers },
        body: JSON.stringify(openOptions.body ?? {}),
      })
      if (!res.ok) throw new Error(`${openOptions.endpoint} answered ${res.status}`)
      pay = await res.json()
      if (!pay.id || !pay.client_secret) throw new Error(`${openOptions.endpoint} gave no id and client_secret`)
    } catch (e) {
      loader.catch(() => {})
      openOptions.onError?.({ code: "endpoint_failed", message: (e as Error).message })
      return null
    }
    openOptions.intent = pay.id
    openOptions.secret = pay.client_secret
  }
  return (await loader).open(openOptions)
}

/** What decides whether a mounted checkout must reopen. */
export const checkoutKey = (o: CheckoutOptions) =>
  JSON.stringify([o.intent, o.secret, o.endpoint, o.body, o.height, o.compact, o.flat, o.footer, o.layout])
