import { defineComponent, h, onBeforeUnmount, onMounted, ref, watch, type PropType } from "vue"
import { khqrImageProps } from "../khqr.js"
import { openCheckout, type CheckoutHandle } from "./core.js"

export type { CheckoutOptions } from "./core.js"

/** <CamBillCheckout :intent :secret @success="…" /> (or :endpoint and :body) draws the checkout inline.
 *  Events: ready, success ({ id, status, returnUrl }), expired, error, close. */
export const CamBillCheckout = defineComponent({
  name: "CamBillCheckout",
  props: {
    intent: String,
    secret: String,
    /** Your route answering { id, client_secret }; replaces intent and secret. */
    endpoint: String,
    body: null as unknown as PropType<unknown>,
    height: Number,
    compact: Boolean,
    flat: Boolean,
    footer: String as PropType<"center">,
    /** false keeps the page here instead of following success_url/cancel_url. */
    redirect: { type: Boolean, default: true },
    integrity: String,
    version: String,
    base: String,
  },
  emits: ["ready", "success", "expired", "error", "close"],
  setup(props, { emit }) {
    const host = ref<HTMLElement | null>(null)
    let handle: CheckoutHandle | null = null
    let token = 0
    function mount() {
      const mine = ++token
      handle?.close()
      handle = null
      openCheckout(
        {
          intent: props.intent,
          secret: props.secret,
          endpoint: props.endpoint,
          body: props.body,
          container: host.value!,
          height: props.height,
          compact: props.compact,
          flat: props.flat,
          footer: props.footer,
          redirect: props.redirect,
          integrity: props.integrity,
          version: props.version,
          onReady: () => emit("ready"),
          onSuccess: (e) => emit("success", e),
          onExpired: (e) => emit("expired", e),
          onError: (e) => emit("error", e),
          onClose: () => emit("close"),
        },
        props.base
      )
        .then((h) => (mine === token ? (handle = h) : h?.close()))
        .catch((e: Error) => emit("error", { code: "load_failed", message: e.message }))
    }
    onMounted(mount)
    watch(() => JSON.stringify([props.intent, props.secret, props.endpoint, props.body, props.height, props.compact, props.flat, props.footer]), mount)
    onBeforeUnmount(() => {
      token++
      handle?.close()
    })
    return () => h("div", { ref: host })
  },
})

/** <KhqrCard :qr-string="payment.qr_string" />: the standard KHQR card.
 *  class, style and @error land on the image. */
export const KhqrCard = defineComponent({
  name: "KhqrCard",
  props: {
    qrString: { type: String, required: true },
    width: Number,
    alt: String,
    format: String as PropType<"svg" | "png">,
    base: String,
  },
  setup(props) {
    return () =>
      h(
        "img",
        khqrImageProps({
          qrString: props.qrString,
          width: props.width,
          alt: props.alt,
          format: props.format,
          base: props.base,
        })
      )
  },
})
