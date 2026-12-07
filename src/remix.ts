/** Remix and React Router 7: `export const action = webhook({ … })`. */
import * as server from "./server.js";

export type { CheckoutHandlerOptions, WebhookHandlerOptions } from "./server.js";

export const checkout = (...a: Parameters<typeof server.checkout>) =>
  server.withRequest(server.checkout(...a));

export const webhook = (...a: Parameters<typeof server.webhook>) =>
  server.withRequest(server.webhook(...a));
