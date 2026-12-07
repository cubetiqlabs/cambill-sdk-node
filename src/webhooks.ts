/** Webhook signature verification, on Web Crypto only, so it works the same in
 *  Node, Bun, Deno and Workers. CamBill signs `"<t>.<body>"` with HMAC-SHA256
 *  and sends `X-Cambill-Signature: t=<unix>,v1=<hex>`. */

import { CamBillError } from "./http.js";
import type { CamBillEvent, WebhookEvent } from "./types.js";

export interface VerifyWebhookInput {
  /** The raw request body, exactly as received: not a re-serialised object. */
  payload: string | Uint8Array;
  /** The `X-Cambill-Signature` header. */
  signature: string;
  /** The signing secret (`whsec_…`) from the dashboard. */
  secret: string;
  /** How far the signed time may be from now, in seconds (default 300). */
  toleranceSeconds?: number;
  /** Overrides "now" in tests, in seconds. */
  now?: number;
}

const encoder = new TextEncoder();
const bytes = (p: string | Uint8Array) =>
  typeof p === "string" ? encoder.encode(p) : p;

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function parse(signature: string): { t: number; v1: string[] } | null {
  let t = NaN;
  const v1: string[] = [];
  for (const part of signature.split(",")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq);
    const value = trimmed.slice(eq + 1);
    if (key === "t" && /^\d+$/.test(value)) t = Number(value);
    else if (key === "v1" && /^[0-9a-f]{64}$/i.test(value))
      v1.push(value.toLowerCase());
  }
  return Number.isSafeInteger(t) && v1.length > 0 ? { t, v1 } : null;
}

function payloadMessage(
  atSeconds: number,
  payload: string | Uint8Array,
): Uint8Array {
  const body = bytes(payload);
  const prefix = encoder.encode(`${atSeconds}.`);
  const message = new Uint8Array(prefix.length + body.length);
  message.set(prefix);
  message.set(body, prefix.length);
  return message;
}

async function importHmacKey(
  secret: string,
  usage: "sign" | "verify",
): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    [usage],
  );
}

/** Signs a body the way CamBill does. Exported for tests and fixtures. */
export async function signWebhook(
  secret: string,
  atSeconds: number,
  payload: string | Uint8Array,
): Promise<string> {
  if (!secret) throw new CamBillError("Webhook secret is required");
  const key = await importHmacKey(secret, "sign");
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    payloadMessage(atSeconds, payload) as BufferSource,
  );
  const hex = Array.from(new Uint8Array(mac), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  return `t=${atSeconds},v1=${hex}`;
}

/** Throws a CamBillError unless the signature is valid and recent. */
export async function verifyWebhook(input: VerifyWebhookInput): Promise<void> {
  if (!input.secret)
    throw new CamBillError("The webhook signing secret is required", {
      status: 400,
    });
  const tolerance = input.toleranceSeconds ?? 300;
  if (!Number.isFinite(tolerance) || tolerance < 0)
    throw new CamBillError(
      "toleranceSeconds must be a finite non-negative number",
      { status: 400 },
    );
  const parsed = parse(input.signature ?? "");
  if (!parsed)
    throw new CamBillError(
      "The webhook signature header is missing or malformed",
      { status: 400 },
    );
  const now = input.now ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - parsed.t) > tolerance)
    throw new CamBillError(
      "The webhook timestamp is outside the allowed window",
      { status: 400 },
    );
  const key = await importHmacKey(input.secret, "verify");
  const message = payloadMessage(parsed.t, input.payload);
  for (const sig of parsed.v1) {
    if (
      await crypto.subtle.verify(
        "HMAC",
        key,
        hexToBytes(sig) as BufferSource,
        message as BufferSource,
      )
    )
      return;
  }
  throw new CamBillError("The webhook signature does not match", {
    status: 400,
  });
}

/**
 * Verifies, then returns the event, typed: switch on `event.type` and
 * `event.data` is that object. The one call a webhook handler needs.
 */
export async function constructEvent(
  input: VerifyWebhookInput,
): Promise<CamBillEvent>;
/** The same, naming the type of `data` yourself. */
export async function constructEvent<T>(
  input: VerifyWebhookInput,
): Promise<WebhookEvent<T>>;
export async function constructEvent(
  input: VerifyWebhookInput,
): Promise<WebhookEvent<unknown>> {
  await verifyWebhook(input);
  const text =
    typeof input.payload === "string"
      ? input.payload
      : new TextDecoder().decode(input.payload);
  return JSON.parse(text) as WebhookEvent<unknown>;
}
