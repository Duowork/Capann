import type { RateLimiter } from "./rate-limiter";

/**
 * Worker bindings. Plain-text settings live in `wrangler.jsonc` `vars`;
 * everything marked "secret" is set with `wrangler secret put` (or `.dev.vars`
 * locally) and must never be committed.
 */
export interface Env {
  /**
   * `sub:<email>`: the address's Premium subscriptions (see subscriptions.ts).
   * `checkout:<id>`: a checkout that was paid, for a day (routes/billing.ts).
   */
  SUBSCRIPTIONS: KVNamespace;
  /** Recordings (`recordings/`) and the per-owner index (`owners/`). */
  RECORDINGS: R2Bucket;
  /** Strongly consistent counters: email rate limits and one-time tokens. */
  RATE_LIMITER: DurableObjectNamespace<RateLimiter>;

  /** Website origin, e.g. https://capann.example. Hosts /verify and /view-my-links. */
  SITE_URL: string;
  /** Extra CORS origins, comma-separated, e.g. chrome-extension://<id>. */
  ALLOWED_ORIGINS: string;
  /** Sender address, e.g. "Capann <login@capann.example>". */
  EMAIL_FROM: string;
  /** "resend" in production; "console" logs links instead of sending (local dev only). */
  EMAIL_TRANSPORT: string;
  /**
   * Cloudflare Email Sending: sends instead of Resend once Resend's daily or
   * monthly quota is used up. Absent until a sending domain is set up in
   * Cloudflare and the `send_email` binding is added to wrangler.jsonc.
   */
  EMAIL?: SendEmail;
  /**
   * The fallback's sender, on a domain set up in Cloudflare Email Sending.
   * Defaults to EMAIL_FROM.
   */
  EMAIL_FALLBACK_FROM?: string;
  /** The Premium product in Bachs (`prod_…`). Sandbox and live have different ones. */
  BACHS_PRODUCT_ID: string;
  /** The Pay-per-day product in Bachs, without a billing cycle. */
  BACHS_ONE_TIME_PRODUCT_ID: string;
  /** Tests only: a stand-in for Bachs' API. Otherwise the key decides sandbox or live. */
  BACHS_API_URL?: string;
  /** Largest single-request upload. Workers cap request bodies at 100 MB on Free/Pro. */
  MAX_UPLOAD_BYTES: string;
  /** Largest recording accepted through multipart upload. */
  MAX_RECORDING_BYTES: string;

  /** secret: HMAC key for every token this Worker issues. 32+ random bytes. */
  JWT_SECRET: string;
  /** secret: Resend API key. */
  RESEND_API_KEY: string;
  /** secret: Bachs API key (`sk_sandbox_…` or `sk_live_…`) with `payments:write`. */
  BACHS_API_KEY: string;
  /** secret: the webhook endpoint's signing secret (`whsec_…`). */
  BACHS_WEBHOOK_SECRET: string;
}
