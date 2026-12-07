/** Route handlers for any framework that speaks Web `Request`/`Response`
 *  (Next.js, Remix, React Router, TanStack Start, Hono, Bun, Deno, Workers).
 *  `@cubis/cambill/next`, `/remix` and `/tanstack-start` are thin wrappers. */

import { CamBill } from "./cambill.js";
import { CamBillError } from "./http.js";
import type { CamBillEvent, CamBillEventType, PaymentIntentInput, WebhookEvent } from "./types.js";
import { constructEvent } from "./webhooks.js";

const env = (name: string): string | undefined =>
  (globalThis as any).process?.env?.[name];

const json = (body: unknown, status = 200, type = "application/json") =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": type, "cache-control": "no-store" },
  });

const problem = (status: number, title: string) =>
  json({ title, status }, status, "application/problem+json");

export interface CheckoutHandlerOptions {
  /** A client to reuse. Otherwise one is made from `apiKey` or `CAMBILL_API_KEY`. */
  cambill?: CamBill;
  apiKey?: string;
  baseUrl?: string;
}

/**
 * `POST` handler that creates a payment and answers `{ id, client_secret }`,
 * which is all the checkout widget needs. You decide the amount in `create`,
 * from your own data, never from what the browser sent. Return `null` to
 * refuse (404), or throw a `Response` to answer with it.
 */
export function checkout(
  create: (request: Request) => PaymentIntentInput | null | Promise<PaymentIntentInput | null>,
  options: CheckoutHandlerOptions = {},
) {
  let client = options.cambill;
  return async (request: Request): Promise<Response> => {
    if (request.method !== "POST") return problem(405, "Method Not Allowed");
    try {
      const input = await create(request);
      if (!input) return problem(404, "Not Found");
      client ??= new CamBill({
        apiKey: options.apiKey ?? env("CAMBILL_API_KEY") ?? "",
        baseUrl: options.baseUrl ?? env("CAMBILL_BASE_URL"),
      });
      const intent = await client.paymentIntents.create(input);
      return json({ id: intent.id, client_secret: intent.client_secret });
    } catch (e) {
      if (e instanceof Response) return e;
      // An API refusal keeps its status and title; anything else (including a
      // missing key) is a plain 500, so no detail of your setup reaches the page.
      if (e instanceof CamBillError && e.status >= 400 && e.status < 500)
        return problem(e.status, e.title ?? "Bad Request");
      console.error("cambill checkout:", e);
      return problem(500, "Internal Server Error");
    }
  };
}

/** The event of one type, `data` typed (members of the union share types). */
type EventOf<K, E = CamBillEvent> =
  E extends WebhookEvent<infer D, infer T> ? (K extends T ? WebhookEvent<D, K> : never) : never;

type Handlers = {
  [K in CamBillEventType]?: (
    event: EventOf<K>,
  ) => unknown | Promise<unknown>;
} & {
  /** Runs for every verified event, after its own handler. */
  "*"?: (event: CamBillEvent) => unknown | Promise<unknown>;
};

export interface WebhookHandlerOptions {
  /** The signing secret (`whsec_…`). Defaults to `CAMBILL_WEBHOOK_SECRET`. */
  secret?: string;
  toleranceSeconds?: number;
  /** Maximum request body size in bytes (default 1 MiB). */
  maxBodyBytes?: number;
}

class PayloadTooLargeError extends Error {}

async function readBoundedBody(
  request: Request,
  maxBytes: number,
): Promise<Uint8Array> {
  const lenHeader = request.headers.get("content-length");
  if (lenHeader !== null) {
    const len = Number(lenHeader);
    if (Number.isFinite(len) && len > maxBytes) {
      throw new PayloadTooLargeError();
    }
  }
  if (!request.body) {
    const buf = new Uint8Array(await request.arrayBuffer());
    if (buf.byteLength > maxBytes) throw new PayloadTooLargeError();
    return buf;
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new PayloadTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/**
 * `POST` handler that verifies the signature on the raw body, then runs the
 * handler for the event's type. Answers 400 to a bad signature, 500 when your
 * handler throws (so CamBill retries), and 204 otherwise, including for event
 * types you do not handle. Deliveries can repeat: make handlers idempotent.
 */
export function webhook(handlers: Handlers, options: WebhookHandlerOptions = {}) {
  const maxBodyBytes = options.maxBodyBytes ?? 1024 * 1024;
  return async (request: Request): Promise<Response> => {
    if (request.method !== "POST") return problem(405, "Method Not Allowed");
    const secret = options.secret ?? env("CAMBILL_WEBHOOK_SECRET");
    if (!secret) {
      console.error("cambill webhook: set CAMBILL_WEBHOOK_SECRET");
      return problem(500, "Internal Server Error");
    }
    const signature = request.headers.get("x-cambill-signature");
    if (!signature) return problem(400, "Invalid Signature");
    let payload: Uint8Array;
    try {
      payload = await readBoundedBody(request, maxBodyBytes);
    } catch (e) {
      if (e instanceof PayloadTooLargeError)
        return problem(413, "Payload Too Large");
      return problem(400, "Invalid Body");
    }
    let event: CamBillEvent;
    try {
      event = await constructEvent({
        payload,
        signature,
        secret,
        toleranceSeconds: options.toleranceSeconds,
      });
    } catch {
      return problem(400, "Invalid Signature");
    }
    try {
      const handler = Object.hasOwn(handlers, event.type)
        ? (handlers[event.type] as ((e: CamBillEvent) => unknown) | undefined)
        : undefined;
      await handler?.(event);
      await handlers["*"]?.(event);
    } catch (e) {
      console.error(`cambill webhook ${event.type} ${event.id}:`, e);
      return problem(500, "Internal Server Error");
    }
    return new Response(null, { status: 204 });
  };
}

/** Wraps a handler for frameworks that pass `{ request }` (Remix, React
 *  Router, TanStack Start). */
export const withRequest =
  (handler: (request: Request) => Promise<Response>) =>
  ({ request }: { request: Request }) =>
    handler(request);
