import { PAY_PER_DAY } from "@capann/contract";
import type { CancelPlanResponse, CheckoutResponse } from "@capann/contract";
import {
  cancelSubscription,
  createCheckout,
  createDayCheckout,
  parseBachsEvent,
  parseDayPass,
  verifyBachsSignature,
} from "../bachs";
import type { Env } from "../env";
import { HttpError, json, readJson } from "../http";
import { hit } from "../rate-limiter";
import {
  applyDayPass,
  applySubscriptionEvent,
  cancelPlan,
  currentPlan,
  isSubscribed,
} from "../subscriptions";
import { requireBearer } from "../tokens";

/** Each checkout is a request to Bachs, so one account or visitor can't make them endlessly. */
const CHECKOUT_LIMIT = 10;
const CHECKOUT_WINDOW_MS = 15 * 60 * 1000;

async function limitCheckouts(env: Env, who: string): Promise<void> {
  const { allowed, retryAfterSeconds } = await hit(
    env,
    `checkout:${who}`,
    CHECKOUT_LIMIT,
    CHECKOUT_WINDOW_MS,
  );
  if (!allowed)
    throw new HttpError(429, "RATE_LIMITED", "Too many tries. Try again in a few minutes.", {
      "retry-after": String(retryAfterSeconds),
    });
}

/**
 * POST /api/checkout  (Bearer session)
 * Creates a Bachs checkout for the signed-in email. The extension's Upgrade
 * opens it in a tab; the website's `/verify?…&next=checkout` opens it with the
 * session it has just exchanged from an emailed link. Requiring a session ties
 * the payment to an address the user has proven they own, which is the address
 * the webhook will mark as paid, and lets the answer say it already pays.
 */
export async function checkout(request: Request, env: Env): Promise<Response> {
  const { sub: email } = await requireBearer(request, env, ["session"] as const);
  // A second subscription would bill the same person twice. Days bought once
  // don't count: a subscription can follow them.
  if (await isSubscribed(env, email))
    throw new HttpError(409, "ALREADY_PAID", "Premium is already active for this email.");

  await limitCheckouts(env, email);
  return json({ url: await createCheckout(env, email) } satisfies CheckoutResponse);
}

/** Pay-per-day's limits, as the error the API sends for anything outside them. */
export function checkDays(days: unknown): number {
  const { minDays, maxDays } = PAY_PER_DAY;
  if (typeof days !== "number" || !Number.isInteger(days) || days < minDays || days > maxDays)
    throw new HttpError(400, "INVALID_DAYS", `Choose from ${minDays} to ${maxDays} days.`);
  return days;
}

/**
 * POST /api/checkout/days  { days }  (Bearer session)
 * Creates a Bachs checkout for Pay-per-day, for the signed-in address. Capann
 * asks with its own session (`capann-day-checkout`); the website, which has no
 * sign-in, with the one `/verify?…&next=checkout&days=N` exchanges from an
 * emailed link. An address with a subscription is refused before anything is
 * paid, because days bought during it would only wait for it to end.
 */
export async function dayCheckout(request: Request, env: Env): Promise<Response> {
  const { sub: email } = await requireBearer(request, env, ["session"] as const);
  const days = checkDays((await readJson(request)).days);
  if (await isSubscribed(env, email))
    throw new HttpError(
      409,
      "ALREADY_PAID",
      "Your monthly subscription is active. Days can be bought once it ends.",
    );
  await limitCheckouts(env, email);
  return json({ url: await createDayCheckout(env, days, email) } satisfies CheckoutResponse);
}

/**
 * POST /api/plan/cancel  (Bearer session)
 * Cancel in Capann's Settings: the subscription is cancelled at the end of the
 * paid month, and days end now, without a refund. Answers with what is left.
 */
export async function cancel(request: Request, env: Env): Promise<Response> {
  const { sub: email } = await requireBearer(request, env, ["session"] as const);
  await limitCheckouts(env, `cancel:${email}`);
  if (!(await cancelPlan(env, email, (id) => cancelSubscription(env, id))))
    throw new HttpError(409, "NOTHING_TO_CANCEL", "There's no Premium to cancel.");
  const plan = await currentPlan(env, email);
  return json({ paid: plan !== null, plan } satisfies CancelPlanResponse);
}

const MAX_WEBHOOK_BYTES = 256 * 1024;

/**
 * POST /api/webhooks/bachs
 * Verifies the signature over the raw body, then updates `sub:<email>` in KV.
 * Bachs doesn't retry a 4xx, so only a delivery that should be refused gets
 * one; anything that goes wrong here is a 500, and the delivery comes again.
 */
export async function bachsWebhook(request: Request, env: Env): Promise<Response> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_WEBHOOK_BYTES)
    throw new HttpError(413, "BODY_TOO_LARGE", "Webhook body is too large.");
  const rawBody = await request.text();
  if (rawBody.length > MAX_WEBHOOK_BYTES)
    throw new HttpError(413, "BODY_TOO_LARGE", "Webhook body is too large.");

  if (!(await verifyBachsSignature(request, rawBody, env.BACHS_WEBHOOK_SECRET)))
    throw new HttpError(401, "INVALID_SIGNATURE", "Webhook signature is not valid.");

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    throw new HttpError(400, "INVALID_JSON", "Webhook body must be JSON.");
  }

  // Without it no subscription can be recognized, and payments would be lost.
  if (!env.BACHS_PRODUCT_ID) throw new Error("BACHS_PRODUCT_ID is not set");

  const pass = parseDayPass(body);
  if (pass) return json({ received: true, applied: await applyDayPass(env, pass) });
  const event = parseBachsEvent(body, env.BACHS_PRODUCT_ID);
  const applied = event ? await applySubscriptionEvent(env, event) : false;
  return json({ received: true, applied });
}
