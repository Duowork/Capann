import { PAY_PER_DAY } from "@capann/contract";
import type { CheckoutResponse } from "@capann/contract";
import { normalizeEmail } from "../email";
import {
  createCheckout,
  createDayCheckout,
  parseBachsEvent,
  parseDayPass,
  verifyBachsSignature,
} from "../bachs";
import type { Env } from "../env";
import { HttpError, json, readJson } from "../http";
import { hit } from "../rate-limiter";
import { applyDayPass, applySubscriptionEvent, isPaid } from "../subscriptions";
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

/** The website's checkouts have no account to count against, so they count per visitor. */
const visitor = (request: Request): string =>
  `ip:${request.headers.get("cf-connecting-ip") ?? "unknown"}`;

/**
 * POST /api/checkout  (Bearer session)
 * Creates a Bachs checkout for the signed-in email; the extension opens it in a
 * tab. Requiring a session ties the payment to an address the user has proven
 * they own, which is the address the webhook will mark as paid.
 */
export async function checkout(request: Request, env: Env): Promise<Response> {
  const { sub: email } = await requireBearer(request, env, ["session"] as const);
  // A second subscription would bill the same person twice.
  if (await isPaid(env, email))
    throw new HttpError(409, "ALREADY_PAID", "Premium is already active for this email.");

  await limitCheckouts(env, email);
  return json({ url: await createCheckout(env, email) } satisfies CheckoutResponse);
}

/**
 * POST /api/checkout/days  { days }
 * Creates a Bachs checkout for Pay-per-day. The website has no sign-in, so there
 * is no session: Premium goes to the email typed at checkout, and using it still
 * means signing in with that address.
 */
export async function dayCheckout(request: Request, env: Env): Promise<Response> {
  const { days } = await readJson(request);
  const { minDays, maxDays } = PAY_PER_DAY;
  if (typeof days !== "number" || !Number.isInteger(days) || days < minDays || days > maxDays)
    throw new HttpError(400, "INVALID_DAYS", `Choose from ${minDays} to ${maxDays} days.`);

  await limitCheckouts(env, visitor(request));
  return json({ url: await createDayCheckout(env, days) } satisfies CheckoutResponse);
}

/**
 * POST /api/checkout/monthly  { email }
 * The website's monthly checkout when Capann isn't signed in in that browser
 * (otherwise the extension uses `/api/checkout`). Bachs needs an email to start
 * a subscription, so the visitor types one, and Premium goes to that address.
 * It isn't proven, so the answer is the same whether or not it already has
 * Premium: nobody can use this to find out who has it.
 */
export async function monthlyCheckout(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  if (!email) throw new HttpError(400, "INVALID_EMAIL", "Enter a valid email address.");

  await limitCheckouts(env, visitor(request));
  return json({ url: await createCheckout(env, email) } satisfies CheckoutResponse);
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
