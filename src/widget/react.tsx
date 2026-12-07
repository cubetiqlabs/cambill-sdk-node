"use client"

import { useCallback, useEffect, useRef, type CSSProperties, type ImgHTMLAttributes } from "react"
import { khqrImageProps, type KhqrCardOptions } from "../khqr.js"
import { checkoutKey, openCheckout, type CheckoutHandle, type CheckoutOptions } from "./core.js"

export type { CheckoutOptions } from "./core.js"

type Props = Omit<CheckoutOptions, "container"> & {
  /** Where the loader script comes from; leave unset for CamBill. */
  base?: string
  className?: string
  style?: CSSProperties
}

/** Keeps the latest options without reopening when a callback changes. */
function useLatest<T>(v: T) {
  const r = useRef(v)
  r.current = v
  return r
}

function run(
  opts: CheckoutOptions,
  latest: { current: CheckoutOptions },
  base: string | undefined
) {
  let handle: CheckoutHandle | null = null
  let gone = false
  const call =
    <K extends keyof CheckoutOptions>(k: K) =>
    (...a: any[]) =>
      (latest.current[k] as any)?.(...a)
  openCheckout(
    {
      ...opts,
      onReady: call("onReady"),
      onSuccess: call("onSuccess"),
      onExpired: call("onExpired"),
      onError: call("onError"),
      onClose: call("onClose"),
    },
    base
  )
    .then((h) => {
      if (gone) h?.close()
      else handle = h
    })
    .catch((e: Error) =>
      latest.current.onError?.({ code: "load_failed", message: e.message })
    )
  return () => {
    gone = true
    handle?.close()
  }
}

/** Renders the checkout inline, where the component sits. */
export function CamBillCheckout({ base, className, style, ...opts }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const latest = useLatest<CheckoutOptions>(opts)
  const key = checkoutKey(opts)
  useEffect(
    () => run({ ...latest.current, container: host.current! }, latest, base),
    // Reopen only when the payment or its look changes, never for a callback.
    [key, base, latest]
  )
  return <div ref={host} className={className} style={style} />
}

/** The standard KHQR card for any KHQR payload. Other `<img>` attributes
 *  (className, style, onError, onLoad) pass through. */
export function KhqrCard({
  qrString,
  base,
  format,
  width,
  alt,
  ...img
}: KhqrCardOptions & Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "width" | "height" | "alt">) {
  return <img {...img} {...khqrImageProps({ qrString, base, format, width, alt })} />
}

/** For modal layouts: `const { open } = useCamBillCheckout()`, call `open(…)`
 *  from a click. It closes with the component. */
export function useCamBillCheckout(base?: string) {
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])
  const open = useCallback(
    (opts: CheckoutOptions) => {
      stop.current?.()
      stop.current = run(opts, { current: opts }, base)
    },
    [base]
  )
  return { open, close: () => stop.current?.() }
}
