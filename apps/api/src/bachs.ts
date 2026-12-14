/**
 * bachs.ts — the only file that knows Bachs' API and webhook format.
 *
 * Written from Bachs' documentation (docs.bachs.io, read December 2026):
 * - Webhooks: /guides/webhooks/overview (signature, envelope, retries)
 * - Which event means what: /guides/subscriptions/lifecycle
 * - Checkout: /guides/checkout/checkout-sessions
 * - Cancelling: /api-reference/subscriptions/cancel-subscription
 * - Refunds: /guides/refunds, /api-reference/refunds/create-refund
 *
 * The webhook endpoint in Bachs needs these events: `checkout.completed`,
 * `invoice.paid`, `customer.subscription.created`, `.updated`, and `.deleted`,
 * and `refund.failed`. Anything else is acknowledged and ignored.
 */

import { PAY_PER_DAY, PREMIUM_MONTHLY_USD, UPGRADED_PATH } from "@capann/contract";
import { normalizeEmail } from "./email";
import type { Env } from "./env";
import { HttpError } from "./http";
import type { DayPass, SubscriptionEvent, SubscriptionState } from "./subscriptions";
import { nowSeconds } from "./tokens";

// ── Webhook signature ─────────────────────────────────────────────────────

/** `t=<unix seconds>,v1=<hex>[,v1=<hex>]`: one `v1` per secret while one is being rotated. */
const SIGNATURE_HEADER = "x-bachs-signature-v2";
/** A delivery signed longer ago than this is refused as a replay. */
const TOLERANCE_SECONDS = 300;

const encoder = new TextEncoder();

function decodeHex(hex: string): Uint8Array | null {
  if (!/^[0-9a-f]{64}$/i.test(hex)) return null;
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

export async function verifyBachsSignature(
  request: Request,
  rawBody: string,
  secret: string,
): Promise<boolean> {
  if (!secret) return false;
  const fields = (request.headers.get(SIGNATURE_HEADER) ?? "")
    .split(",")
    .map((field) => field.trim().split("=", 2));
  const timestamp = fields.find(([name]) => name === "t")?.[1] ?? "";
  if (!/^\d+$/.test(timestamp)) return false;
  if (Math.abs(nowSeconds() - Number(timestamp)) > TOLERANCE_SECONDS) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const signed = encoder.encode(`${timestamp}.${rawBody}`);
  for (const [name, value] of fields) {
    const signature = name === "v1" ? decodeHex(value ?? "") : null;
    // Constant-time comparison.
    if (signature && (await crypto.subtle.verify("HMAC", key, signature, signed))) return true;
  }
  return false;
}

// ── Webhook events ────────────────────────────────────────────────────────

/**
 * What each subscription status means for access. `past_due` keeps it: Bachs
 * retries a failed renewal for about nine days, then cancels. A status that
 * isn't listed gives no access.
 */
const STATES: Record<string, SubscriptionState> = {
  trialing: "active",
  active: "active",
  past_due: "active",
  unpaid: "inactive",
  paused: "inactive",
  canceled: "ended",
};

interface BachsEvent {
  type?: unknown;
  created_at?: unknown;
  data?: {
    customer?: { email?: unknown } | null;
    // customer.subscription.*
    subscription_id?: unknown;
    product_id?: unknown;
    status?: unknown;
    current_period_end?: unknown;
    cancel_at_period_end?: unknown;
    // invoice.paid
    subscription?: { subscription_id?: unknown } | null;
    period_end?: unknown;
    // checkout.completed
    checkout_id?: unknown;
    payment_status?: unknown;
    customer_details?: { email?: unknown } | null;
    metadata?: Record<string, unknown> | null;
    charge?: { id?: unknown } | null;
  };
}

/**
 * The change an event makes to a subscription, or null when it makes none.
 * Throws when an event that should change one can't be read: the delivery then
 * fails, so Bachs retries it and shows it, instead of a payment being lost.
 */
export function parseBachsEvent(body: unknown, productId: string): SubscriptionEvent | null {
  const { type, created_at: createdAt, data } = (body ?? {}) as BachsEvent;

  let change: Pick<SubscriptionEvent, "state" | "starts" | "cancelling">;
  let id: unknown;
  let periodEnd: unknown;
  switch (type) {
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const status = type === "customer.subscription.deleted" ? "canceled" : data?.status;
      change = {
        state: STATES[String(status)] ?? "inactive",
        // The Bachs account may sell other products: they don't start Premium.
        starts: data?.product_id === productId,
        // Cancelled at the period's end, in Capann or in Bachs' portal (where it can be undone).
        cancelling: data?.cancel_at_period_end === true,
      };
      id = data?.subscription_id;
      periodEnd = data?.current_period_end;
      break;
    }
    case "invoice.paid":
      // A one-off invoice has no subscription.
      if (!data?.subscription) return null;
      // The invoice doesn't name a product, so it only renews a subscription
      // already known to be Capann's.
      change = { state: "active", starts: false };
      id = data.subscription.subscription_id;
      periodEnd = data.period_end;
      break;
    default:
      return null;
  }

  const email = normalizeEmail(data?.customer?.email);
  const at = Date.parse(String(createdAt));
  const end = Date.parse(String(periodEnd));
  if (!email || typeof id !== "string" || !id || Number.isNaN(at) || Number.isNaN(end))
    throw new Error(`Unreadable Bachs event: ${type}`);
  return { ...change, email, subscriptionId: id, periodEnd: Math.floor(end / 1000), at };
}

/** Checkout metadata that says how many days were bought. Only `createDayCheckout` sets it. */
const DAYS_KEY = "capann_days";

/**
 * The days a completed checkout paid for, or null when it wasn't for days (a
 * subscription's checkout completes too). Throws, like `parseBachsEvent`, when
 * days were bought but the event can't be read.
 */
export function parseDayPass(body: unknown): DayPass | null {
  const { type, created_at: createdAt, data } = (body ?? {}) as BachsEvent;
  const bought = data?.metadata?.[DAYS_KEY];
  if (type !== "checkout.completed" || bought === undefined || data?.payment_status !== "paid")
    return null;

  const days = Number(bought);
  // A buyer who isn't a customer in Bachs yet is only in `customer_details`.
  const email = normalizeEmail(data.customer?.email ?? data.customer_details?.email);
  const { checkout_id: checkoutId } = data;
  const at = Date.parse(String(createdAt));
  if (!email || typeof checkoutId !== "string" || !checkoutId || !(days > 0) || Number.isNaN(at))
    throw new Error(`Unreadable Bachs event: ${type}`);
  const chargeId = data.charge?.id;
  return { email, checkoutId, days, at, ...(typeof chargeId === "string" && chargeId ? { chargeId } : {}) };
}

/** Refunds this API makes are referenced by the checkout they give back. */
const REFUND_PREFIX = "capann-days-";

/**
 * The checkout whose refund failed, from `refund.failed` for a refund this API
 * made (`refundDayPass`), or null for any other event.
 */
export function parseFailedRefund(body: unknown): string | null {
  const { type, data } = (body ?? {}) as { type?: unknown; data?: { reference?: unknown } };
  const reference = data?.reference;
  if (type !== "refund.failed" || typeof reference !== "string" || !reference.startsWith(REFUND_PREFIX))
    return null;
  return reference.slice(REFUND_PREFIX.length) || null;
}

// ── Checkout ──────────────────────────────────────────────────────────────

const CHECKOUT_TIMEOUT_MS = 10_000;

function apiUrl(env: Env): string {
  if (env.BACHS_API_URL) return env.BACHS_API_URL;
  return env.BACHS_API_KEY.startsWith("sk_sandbox_")
    ? "https://sandbox-api.bachs.io"
    : "https://api.bachs.io";
}

/** Where checkout sends people back to. Bachs refuses localhost, so local sites get none. */
function returnUrls(siteUrl: string): { success_url?: string; cancel_url?: string } {
  const { hostname } = new URL(siteUrl);
  if (hostname === "localhost" || hostname === "127.0.0.1") return {};
  return {
    success_url: new URL(UPGRADED_PATH, siteUrl).toString(),
    cancel_url: new URL("/#pricing", siteUrl).toString(),
  };
}

function checkoutFailed(): HttpError {
  return new HttpError(502, "CHECKOUT_FAILED", "We couldn't open checkout. Try again shortly.");
}

/**
 * A checkout for the monthly subscription. It starts when the checkout is paid,
 * and the webhook reports it.
 */
export function createCheckout(env: Env, email: string): Promise<string> {
  return openCheckout(env, env.BACHS_PRODUCT_ID, PREMIUM_MONTHLY_USD, { customer: { email } });
}

/**
 * A checkout for a number of days, paid once. Without an email Bachs asks for
 * the buyer's. The days are one item at their total, because Bachs sells
 * nothing under $1.
 */
export function createDayCheckout(env: Env, days: number, email?: string): Promise<string> {
  return openCheckout(env, env.BACHS_ONE_TIME_PRODUCT_ID, days * PAY_PER_DAY.usd, {
    ...(email ? { customer: { email } } : {}),
    metadata: { [DAYS_KEY]: String(days) },
  });
}

/** A request to Bachs' API. Throws when it can't be made or its answer can't be read. */
async function callBachs(
  env: Env,
  method: string,
  path: string,
  body: object,
): Promise<{ response: Response; body: { error_code?: unknown; detail?: unknown } }> {
  const response = await fetch(`${apiUrl(env)}${path}`, {
    method,
    headers: { authorization: `Bearer ${env.BACHS_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(CHECKOUT_TIMEOUT_MS),
  });
  const text = await response.text();
  return { response, body: text ? JSON.parse(text) : {} };
}

const describe = ({ response, body }: Awaited<ReturnType<typeof callBachs>>) =>
  `${response.status} ${body.error_code} ${body.detail} request=${response.headers.get("x-request-id")}`;

/**
 * Cancels a subscription at the end of its paid period: Bachs charges nothing
 * more, and sends `customer.subscription.deleted` when the period ends. One
 * already cancelled, or unknown to Bachs, counts as done.
 */
export async function cancelSubscription(env: Env, subscriptionId: string): Promise<void> {
  const failed = new HttpError(502, "CANCEL_FAILED", "We couldn't cancel. Try again shortly.");
  if (!env.BACHS_API_KEY) throw failed;
  let answer: Awaited<ReturnType<typeof callBachs>>;
  try {
    answer = await callBachs(env, "DELETE", `/v1/subscriptions/${encodeURIComponent(subscriptionId)}`, {
      cancel_at_period_end: true,
      reason: "Cancelled in Capann",
    });
  } catch (error) {
    console.error("[capann] cancel: no readable answer from Bachs", error);
    throw failed;
  }
  if (answer.response.ok) return;
  console.error(`[capann] cancel ${subscriptionId}: ${describe(answer)}`);
  // 400: already cancelled. 404: not Bachs' any more (a sandbox reset, say).
  if (answer.response.status === 400 || answer.response.status === 404) return;
  throw failed;
}

/**
 * Refunds a day pass in full (Bachs keeps its fee on the payment). True once
 * Bachs has the refund, including one asked for before: the checkout is its
 * reference and idempotency key, so a repeated webhook can't refund twice.
 * False when Bachs refuses it (not enough balance, say): the caller gives the
 * days instead. Throws when Bachs can't be reached, so the webhook is retried.
 */
export async function refundDayPass(env: Env, chargeId: string, checkoutId: string): Promise<boolean> {
  const reference = `${REFUND_PREFIX}${checkoutId}`;
  const answer = await callBachs(env, "POST", "/v1/refunds", {
    charge_id: chargeId,
    reference,
    idempotency_key: reference,
    reason: "Days bought during a Premium subscription",
  });
  const { status } = answer.response;
  // 409: the same refund again, or still being made.
  if (answer.response.ok || status === 409) return true;
  console.error(`[capann] refund for ${checkoutId}: ${describe(answer)}`);
  if (status === 429 || status >= 500) throw new Error(`Bachs refund failed: ${status}`);
  return false;
}

/** Creates a hosted checkout for one product at a fixed price and returns its URL. */
async function openCheckout(
  env: Env,
  productId: string,
  usd: number,
  details: { customer?: { email: string }; metadata?: Record<string, string> },
): Promise<string> {
  if (!env.BACHS_API_KEY || !productId)
    throw new HttpError(500, "CHECKOUT_NOT_CONFIGURED", "Checkout isn't configured yet.");

  let response: Response;
  let body: { checkout_url?: unknown; error_code?: unknown; detail?: unknown };
  try {
    response = await fetch(`${apiUrl(env)}/v1/checkout-sessions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.BACHS_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        product_cart: [
          {
            product_id: productId,
            quantity: 1,
            // Replaces the product's own price. One set to "Pay any amount"
            // would let the customer subscribe for a dollar.
            pricing: { price_type: "fixed", amount: usd.toFixed(2) },
          },
        ],
        ...details,
        // Subscriptions are billed to USD cards only.
        billing_currency: "USD",
        // The customer pays the advertised price: Bachs' fee comes out of it,
        // whatever the account's own setting says.
        customer_bears_fee: false,
        ...returnUrls(env.SITE_URL),
      }),
      signal: AbortSignal.timeout(CHECKOUT_TIMEOUT_MS),
    });
    body = await response.json();
  } catch (error) {
    console.error("[capann] checkout: no readable answer from Bachs", error);
    throw checkoutFailed();
  }

  if (!response.ok || typeof body?.checkout_url !== "string") {
    // The request id is what Bachs' support asks for.
    console.error(
      `[capann] checkout failed: ${response.status} ${body?.error_code} ${body?.detail} ` +
        `request=${response.headers.get("x-request-id")}`,
    );
    throw checkoutFailed();
  }
  return body.checkout_url;
}
