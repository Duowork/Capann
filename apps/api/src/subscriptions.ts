import type { Env } from "./env";
import { HttpError } from "./http";
import { nowSeconds } from "./tokens";

/**
 * Subscription state is one KV key per email, `sub:<email>`, holding every
 * subscription the address has had, by id. Usually that is one; subscribing
 * again after a cancellation adds another, and the old one's late events then
 * can't touch it. Days bought with Pay-per-day are entries too, by checkout id.
 * A missing key means not paid. Only the Bachs webhook writes it.
 *
 * KV is eventually consistent: a write can take up to ~60 seconds to be seen
 * in every location, so a brand-new subscriber may briefly read as unpaid.
 */

/** "inactive" can become active again (a late payment). "ended" never does. */
export type SubscriptionState = "active" | "inactive" | "ended";

interface Subscription {
  state: SubscriptionState;
  /** End of the latest paid period, unix seconds. */
  periodEnd: number;
  /** When the newest event applied here happened, unix milliseconds. */
  at: number;
  /** Pay-per-day: how many days were bought. Absent for a subscription. */
  days?: number;
}

/** A change to one subscription, read from the payment processor's webhook. */
export interface SubscriptionEvent extends Omit<Subscription, "days"> {
  email: string;
  subscriptionId: string;
  /** Whether this may begin a subscription not seen before, or only change a known one. */
  starts: boolean;
}

/** Days bought once with Pay-per-day, read from the payment processor's webhook. */
export interface DayPass {
  email: string;
  checkoutId: string;
  days: number;
  /** When it was paid, unix milliseconds. */
  at: number;
}

const DAY_SECONDS = 24 * 60 * 60;
/**
 * An active subscription gives access this long past its period, so a late
 * renewal doesn't interrupt anyone (Bachs retries a failed one for about nine
 * days), and a missed cancellation can't give access forever. Days bought once
 * don't renew, so they end on time.
 */
const GRACE_SECONDS = 10 * DAY_SECONDS;
/** Records are kept this long past the period, because an unpaid one can still be paid. */
const KEEP_SECONDS = 60 * DAY_SECONDS;

const key = (email: string) => `sub:${email}`;

async function load(env: Env, email: string): Promise<Record<string, Subscription>> {
  return (await env.SUBSCRIPTIONS.get<Record<string, Subscription>>(key(email), "json")) ?? {};
}

export async function isPaid(env: Env, email: string): Promise<boolean> {
  const now = nowSeconds();
  return Object.values(await load(env, email)).some(
    ({ state, periodEnd, days }) =>
      state === "active" && periodEnd + (days ? 0 : GRACE_SECONDS) > now,
  );
}

/**
 * Whether the address has a subscription that still gives access: the one
 * thing a new subscription would pay for twice. Days bought once don't count,
 * so someone with days left can still subscribe.
 */
export async function isSubscribed(env: Env, email: string): Promise<boolean> {
  const now = nowSeconds();
  return Object.values(await load(env, email)).some(
    ({ state, periodEnd, days }) => !days && state === "active" && periodEnd + GRACE_SECONDS > now,
  );
}

/** KV takes one write per second to a key, and checkout sends several events at once. */
const WRITE_ATTEMPTS = 4;
const WRITE_RETRY_MS = 1100;

/**
 * Applies an event and reports whether it changed anything. Events can arrive
 * twice or out of order, so one older than the state already stored is ignored,
 * and an ended subscription stays ended.
 */
export function applySubscriptionEvent(
  env: Env,
  { email, subscriptionId, starts, state, periodEnd, at }: SubscriptionEvent,
): Promise<boolean> {
  return update(env, email, subscriptionId, (known) => {
    if (known ? known.state === "ended" || known.at > at : !starts) return null;
    // Never shortened: what was paid for stays paid for.
    return { state, periodEnd: Math.max(periodEnd, known?.periodEnd ?? 0), at };
  });
}

/**
 * Adds days bought once and reports whether they were new (Bachs can send the
 * same payment twice). They start when access already paid for ends, so buying
 * more days early loses none.
 */
export function applyDayPass(
  env: Env,
  { email, checkoutId, days, at }: DayPass,
): Promise<boolean> {
  return update(env, email, checkoutId, (known, all) => {
    if (known) return null;
    const paidUntil = Object.values(all)
      .filter(({ state }) => state === "active")
      .map(({ periodEnd }) => periodEnd);
    const start = Math.max(Math.floor(at / 1000), ...paidUntil);
    return { state: "active", periodEnd: start + days * DAY_SECONDS, at, days };
  });
}

/** Writes one entry of the address's record. `change` returns null to leave it as it is. */
async function update(
  env: Env,
  email: string,
  id: string,
  change: (
    known: Subscription | undefined,
    all: Record<string, Subscription>,
  ) => Subscription | null,
): Promise<boolean> {
  for (let attempt = 1; ; attempt++) {
    const subscriptions = await load(env, email);
    const changed = change(subscriptions[id], subscriptions);
    if (!changed) return false;

    subscriptions[id] = changed;
    const latest = Math.max(...Object.values(subscriptions).map((item) => item.periodEnd));
    try {
      await env.SUBSCRIPTIONS.put(key(email), JSON.stringify(subscriptions), {
        expiration: Math.max(latest, nowSeconds()) + KEEP_SECONDS,
      });
      return true;
    } catch (error) {
      // Give up with an error: the webhook answers 500 and Bachs sends it again.
      if (attempt === WRITE_ATTEMPTS) throw error;
      await scheduler.wait(WRITE_RETRY_MS * attempt);
    }
  }
}

export async function requirePaid(env: Env, email: string): Promise<void> {
  if (!(await isPaid(env, email)))
    throw new HttpError(
      402,
      "PAYMENT_REQUIRED",
      "Cloud links are a Premium feature. Upgrade to upload recordings.",
    );
}
