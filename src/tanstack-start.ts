/** TanStack Start: `server: { handlers: { POST: webhook({ … }) } }` on a route. */
import * as server from "./server.js";

export type { CheckoutHandlerOptions, WebhookHandlerOptions } from "./server.js";

export const checkout = (...a: Parameters<typeof server.checkout>) =>
  server.withRequest(server.checkout(...a));

export const webhook = (...a: Parameters<typeof server.webhook>) =>
  server.withRequest(server.webhook(...a));
