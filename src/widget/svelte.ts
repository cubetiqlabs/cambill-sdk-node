import { khqrImageProps, type KhqrCardOptions } from "../khqr.js"
import { checkoutKey, openCheckout, type CheckoutHandle, type CheckoutOptions } from "./core.js"

export type { CheckoutOptions } from "./core.js"

/** `<div use:camBillCheckout={{ intent, secret, onSuccess }} />` draws the
 *  checkout inside the element; `{ endpoint, body }` can replace intent and
 *  secret. Works in Svelte 4 and 5. */
export function camBillCheckout(
  node: HTMLElement,
  options: CheckoutOptions & { base?: string }
) {
  let latest = options
  let handle: CheckoutHandle | null = null
  let token = 0
  let shown = ""
  const forward = (k: keyof CheckoutOptions) => (...a: any[]) => (latest[k] as any)?.(...a)
  function mount() {
    const mine = ++token
    shown = checkoutKey(latest)
    handle?.close()
    handle = null
    openCheckout(
      {
        ...latest,
        container: node,
        onReady: forward("onReady"),
        onSuccess: forward("onSuccess"),
        onExpired: forward("onExpired"),
        onError: forward("onError"),
        onClose: forward("onClose"),
      },
      latest.base
    )
      .then((h) => (mine === token ? (handle = h) : h?.close()))
      .catch((e: Error) => latest.onError?.({ code: "load_failed", message: e.message }))
  }
  mount()
  return {
    update(next: CheckoutOptions & { base?: string }) {
      latest = next
      if (checkoutKey(next) !== shown) mount()
    },
    destroy() {
      token++
      handle?.close()
    },
  }
}

export type { KhqrCardOptions } from "../khqr.js"

/** `<img use:khqrCard={{ qrString }} />` shows the standard KHQR card.
 *  Works in Svelte 4 and 5. */
export function khqrCard(node: HTMLImageElement, options: KhqrCardOptions) {
  const apply = (o: KhqrCardOptions) => {
    const { src, ...rest } = khqrImageProps(o)
    Object.assign(node, rest)
    if (node.src !== src) node.src = src // setting it again would refetch
  }
  apply(options)
  return { update: apply }
}
