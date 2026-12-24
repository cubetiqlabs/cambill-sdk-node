/** The transport: one fetch call with retries, one error type. Nothing
 *  platform-specific, so the same code runs on Node, Bun, Deno and Workers. */

export const VERSION = "0.15.1";

export type FetchLike = typeof globalThis.fetch;

/** An RFC 9457 problem document, as every CamBill endpoint returns on failure. */
export interface ProblemBody {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  trace_id?: string;
}

/**
 * Every failure the SDK raises. `status` is 0 when the request never reached
 * the API (bad input, network error, timeout), so a caller can tell "we did
 * not ask" from "the API said no".
 */
export class CamBillError extends Error {
  readonly name = "CamBillError";
  /** HTTP status, or 0 when the request was never made or got no answer. */
  readonly status: number;
  /** The problem's short title, like "Feature Not Enabled". */
  readonly title?: string;
  /** Quote this when reporting a problem: it finds the request in the audit log. */
  readonly traceId?: string;
  /** Seconds to wait, from Retry-After. */
  readonly retryAfter?: number;
  readonly body?: unknown;

  constructor(
    message: string,
    init: {
      status?: number;
      title?: string;
      traceId?: string;
      retryAfter?: number;
      body?: unknown;
      cause?: unknown;
    } = {},
  ) {
    super(
      message,
      init.cause === undefined ? undefined : { cause: init.cause },
    );
    this.status = init.status ?? 0;
    if (init.title) this.title = init.title;
    if (init.traceId) this.traceId = init.traceId;
    if (init.retryAfter !== undefined) this.retryAfter = init.retryAfter;
    if (init.body !== undefined) this.body = init.body;
  }

  /** True while trying the same call again could still succeed. */
  get retryable(): boolean {
    return this.status === 429 || this.status >= 500 || this.status === 0;
  }
}

export interface HttpConfig {
  baseUrl: string;
  apiKey: string;
  /** Per-attempt timeout in milliseconds. */
  timeout: number;
  /** How many times to try again after a 429, a 5xx or a network error. */
  maxRetries: number;
  fetch: FetchLike;
  headers?: Record<string, string>;
}

export interface RequestOptions {
  /** Aborts the call (and any retries). */
  signal?: AbortSignal;
  /** Sent as the Idempotency-Key header. POSTs get a random one if you give none. */
  idempotencyKey?: string;
  /** Query string values; undefined ones are left out. */
  query?: Record<string, string | number | boolean | undefined>;
}

const isBrowser = typeof document !== "undefined";
const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
const RETRY_CAP_MS = 30_000;

function randomKey(): string {
  return globalThis.crypto.randomUUID();
}

export class Http {
  constructor(private readonly config: HttpConfig) {}

  async call<T>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    path: string,
    body?: unknown,
    options: RequestOptions = {},
  ): Promise<T> {
    const search = new URLSearchParams();
    for (const [k, v] of Object.entries(options.query ?? {}))
      if (v !== undefined) search.set(k, String(v));
    const url = this.config.baseUrl + path + (search.size ? `?${search}` : "");

    const headers: Record<string, string> = {
      accept: "application/json",
      "x-api-key": this.config.apiKey,
      ...this.config.headers,
    };
    if (body !== undefined) headers["content-type"] = "application/json";
    if (!isBrowser) headers["user-agent"] = `cambill-sdk-node/${VERSION}`;
    // One key for every attempt: a retried POST is the same request, never two.
    if (method === "POST")
      headers["idempotency-key"] = options.idempotencyKey ?? randomKey();
    else if (options.idempotencyKey)
      headers["idempotency-key"] = options.idempotencyKey;

    // GET and DELETE are safe to repeat; a POST is, because of its key.
    let attempt = 0;
    for (;;) {
      try {
        return await this.once<T>(method, url, headers, body, options.signal);
      } catch (error) {
        if (
          !(error instanceof CamBillError) ||
          !error.retryable ||
          options.signal?.aborted ||
          attempt >= this.config.maxRetries
        )
          throw error;
        const wait =
          error.retryAfter !== undefined
            ? error.retryAfter * 1000
            : Math.min(300 * 2 ** attempt, 5000) * (0.5 + Math.random() / 2);
        await sleep(Math.min(wait, RETRY_CAP_MS), options.signal);
        attempt++;
      }
    }
  }

  private async once<T>(
    method: string,
    url: string,
    headers: Record<string, string>,
    body: unknown,
    signal?: AbortSignal,
  ): Promise<T> {
    const timeout = AbortSignal.timeout(this.config.timeout);
    const combined = signal ? AbortSignal.any([timeout, signal]) : timeout;
    let response: Response;
    let text: string;
    try {
      response = await this.config.fetch(url, {
        method,
        headers,
        signal: combined,
        redirect: "error",
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      text = await response.text();
    } catch (cause) {
      throw new CamBillError(
        timeout.aborted
          ? `CamBill request timed out after ${this.config.timeout}ms`
          : `CamBill request failed: ${(cause as Error)?.message ?? "network error"}`,
        { cause },
      );
    }

    let data: unknown;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    if (!response.ok) {
      const problem = (
        typeof data === "object" && data !== null ? data : {}
      ) as ProblemBody;
      const retryAfter = Number(response.headers.get("retry-after"));
      throw new CamBillError(
        problem.detail ||
          problem.title ||
          `CamBill returned HTTP ${response.status}`,
        {
          status: response.status,
          title: problem.title,
          traceId:
            problem.trace_id ?? response.headers.get("x-trace-id") ?? undefined,
          ...(Number.isFinite(retryAfter) && retryAfter > 0
            ? { retryAfter }
            : {}),
          body: data,
        },
      );
    }
    return data as T;
  }
}

/** Trailing slashes are stripped so path joining stays predictable. */
export function normalizeBaseUrl(raw: string): string {
  const url = (raw ?? "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(url))
    throw new CamBillError("baseUrl must start with http:// or https://");
  return url;
}
