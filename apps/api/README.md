# Capann API (Cloudflare Worker)

The Premium backend: passwordless sign-in, Bachs subscriptions, recording
uploads to R2, link recovery, and public playback. There are no accounts,
profiles, or databases. A user is an email address, proven by short-lived
signed tokens. The only server state is:

- **KV** `sub:<email>`: the address's Premium subscriptions, their state, and the end of the paid period
- **R2** the recordings, plus a tiny per-owner index for link recovery
- **Durable Objects** strongly consistent counters for rate limits and single-use links

Free features (annotation, local recording) never touch this service.

## How the pieces connect

```
Extension ── POST /api/auth/magic-link ──► Worker ──► Resend ──► inbox
inbox link ─► website /verify ── POST /api/auth/verify ──► 30-day session token
website ── chrome.runtime.sendMessage(extensionId, { kind: "capann-session", token }) ──► extension

Extension ── POST /api/checkout (session) ──► Worker ── POST /v1/checkout-sessions ──► Bachs
          ◄── { url } ──► Bachs checkout tab ── paid ──► website /upgraded
Bachs ── POST /api/webhooks/bachs (signed) ──► KV sub:<email>
Extension ── GET /api/auth/session ──► token with paid: true

Extension ── POST /api/upload or /api/upload/multipart (session) ──► R2
          ◄── { url: https://<worker>/r/<uuid>.webm } ── copied to clipboard

inbox link ─► website /view-my-links ── GET /api/links/list ──► links + countdowns
anyone with the link ── GET /r/<uuid>.webm ──► video (Range supported), 410 after 7 days
```

## API

All bodies are JSON unless noted. Errors are
`{ "error": { "code": "…", "message": "…" } }` with a matching HTTP status;
`message` is safe to show to users.

| Method & path | Auth | Body → Response |
|---|---|---|
| `POST /api/auth/magic-link` | — | `{ email, purpose?: "login" \| "links", next?: "checkout", days? }` → `202 { sent: true }`. Emails `/verify?token=` (login) or `/view-my-links?token=` (links); `next: "checkout"` (login only, else `400 INVALID_NEXT`) adds `&next=checkout`, a checkout link, and `days` (2–30, only with it, else `400 INVALID_DAYS`) adds `&days=N`, one for Pay-per-day. Rate limited: 3 per email and 10 per IP per 15 min → `429` + `Retry-After` |
| `POST /api/auth/verify` | — | `{ token }` (login link token, single use) → `{ token, email, paid, plan, expiresAt }` (30-day session). `plan`: `{ kind: "monthly", endsAt, renews }`, `{ kind: "days", endsAt }`, or `null` |
| `GET /api/auth/session` | session | → same shape, `paid` and `plan` re-read from KV, **same expiry**. Call after checkout |
| `POST /api/plan/cancel` | session | → `{ paid, plan }` what is left. Cancels the subscription at the end of its paid month (Bachs charges nothing more) and ends days at once, without a refund. `409 NOTHING_TO_CANCEL`, `502 CANCEL_FAILED` (nothing changed); 10 per address per 15 min |
| `POST /api/checkout` | session | → `{ url }` a new Bachs checkout for the signed-in email. `409 ALREADY_PAID` when the address has a subscription (days bought once don't count); 10 per 15 min |
| `GET /api/checkout/status?checkout_id=…` | none | → `{ paid }`: whether the webhook has reported this checkout paid (kept for a day). For the website's `/upgraded` |
| `POST /api/checkout/days` | session | `{ days }` (2–30, whole) → `{ url }` a new Bachs checkout for Pay-per-day, paid once, for the signed-in address. `409 ALREADY_PAID` when it has a subscription: days can be bought once it ends. `400 INVALID_DAYS`; 10 per address per 15 min, with `/api/checkout` |
| `POST /api/webhooks/bachs` | Bachs signature | Bachs event → `{ received, applied }` |
| `POST /api/upload` | session + paid | raw video body, `Content-Type: video/webm` or `video/mp4`, or a screenshot, `image/png` (≤ 25 MiB, `MAX_SCREENSHOT_BYTES`; PNG only, never SVG or HTML), `Content-Length` required, ≤ `MAX_UPLOAD_BYTES` → `201 { id, url, size, uploadedAt, expiresAt }` |
| `POST /api/upload/multipart` | session + paid | `{ contentType }` → `201 { uploadToken, partSize, maxParts, expiresAt }` |
| `PUT /api/upload/multipart/:n` | upload token | raw bytes of part `n` (1-based). Every part except the last must be exactly `partSize` → `{ partNumber, etag }` |
| `POST /api/upload/multipart/complete` | upload token | `{ parts: [{ partNumber, etag }] }` → `201` same shape as `/api/upload` |
| `DELETE /api/upload/multipart` | upload token | abandon an upload → `204` |
| `GET /api/links/list` | links token or session | → `{ email, now, retentionSeconds, items: [{ id, url, size, uploadedAt, expiresAt, remainingSeconds }] }`, newest first |
| `GET\|HEAD /r/<uuid>.<ext>` | — (unguessable) | the video, or a screenshot's PNG (`.png`); `Range` → `206`; `410` once 7 days old |
| `GET /health` | — | `ok` |

"Auth" means `Authorization: Bearer <token>`. Tokens carry a purpose and are
only accepted where that purpose fits, so a login link can't act as a session,
and a recovery link can't upload.

| Token | Lifetime | Issued by | Used for |
|---|---|---|---|
| login | 15 min, single use | magic-link | `/api/auth/verify` |
| links | 15 min, reusable | magic-link (`purpose: "links"`) | `/api/links/list` |
| session | 30 days | verify | checkout, uploads, list, refresh |
| upload | 6 h | multipart create | parts, complete, abort for that one upload |

### Uploading from the extension

Recordings over ~95 MB must use multipart: Workers cap a request body at
100 MB on Free/Pro plans, which is roughly five minutes of 1080p. A simple rule
for the client: use `/api/upload` when the blob is under 90 MB, otherwise:

```
POST /api/upload/multipart {contentType}  → uploadToken, partSize
for each partSize slice i (1-based): PUT /api/upload/multipart/i  → {partNumber, etag}
POST /api/upload/multipart/complete {parts}  → {url}
(on failure: DELETE /api/upload/multipart)
```

Upload from the extension's offscreen document or service worker, not the
content script: extension pages are exempt from CORS for hosts in
`host_permissions`; content scripts are not.

## Setup and deploy

```bash
npm install          # at the repo root: one install for every workspace
cd apps/api
npx wrangler login

# 1. Storage
npx wrangler kv namespace create SUBSCRIPTIONS      # paste the id into wrangler.jsonc
npx wrangler r2 bucket create capann-recordings
npm run lifecycle:apply                             # 7-day expiry, see below

# 2. Secrets (prompted, never committed)
npx wrangler secret put JWT_SECRET                  # e.g. `openssl rand -base64 48`
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put BACHS_API_KEY               # sk_sandbox_… or sk_live_…, with payments:write
npx wrangler secret put BACHS_WEBHOOK_SECRET        # whsec_…, see "Bachs" below

# 3. Fill in wrangler.jsonc vars: SITE_URL, EMAIL_FROM, BACHS_PRODUCT_ID,
#    BACHS_ONE_TIME_PRODUCT_ID, ALLOWED_ORIGINS (add chrome-extension://<your extension id>)

npm run deploy
```

Then set up Bachs (below), and verify your sending domain in Resend so
`EMAIL_FROM` is accepted.

### Email fallback

When Resend's quota is used up (`daily_quota_exceeded` or
`monthly_quota_exceeded`), sign-in emails go through Cloudflare Email Sending
instead, once it is set up:

```bash
npx wrangler email sending enable <domain>   # a domain in this Cloudflare account
```

Then uncomment `"send_email": [{ "name": "EMAIL" }]` in `wrangler.jsonc`, and
set the `EMAIL_FALLBACK_FROM` var if the fallback's domain isn't `EMAIL_FROM`'s.
Without the binding, a used-up quota is a 502 as before. Sending to any address
needs the Workers Paid plan.

### Bachs

1. Create two products. Customers see their names at checkout.
   - Premium: $10.00 USD, fixed price, a monthly billing cycle, no trial
     (`BACHS_PRODUCT_ID`).
   - Pay-per-day: no billing cycle (`BACHS_ONE_TIME_PRODUCT_ID`).

   Bachs' docs don't show the dashboard form; `POST /v1/products` works with a
   key that has `products:write`.

   Checkout always charges `PREMIUM_MONTHLY_USD` or `PAY_PER_DAY` (`@capann/contract`),
   whatever the product's own price says: a "Pay any amount" product would otherwise
   let a customer subscribe for $1. The billing cycle does come from the product.
   Subscriptions bill USD cards only, so a naira price on it has no effect.
   Checkout also sends `customer_bears_fee: false`, so Bachs' fee (5% + $0.40 on a
   US card, 1.5% more on others) comes out of the price instead of being added to it.
2. Create an API key with the `payments:write` permission: `BACHS_API_KEY`. Its
   prefix decides whether the Worker talks to the sandbox or to live. Bachs
   doesn't say which permission cancelling a subscription needs; a missing one is
   a 403, logged as `[capann] cancel …`, and Cancel answers `CANCEL_FAILED`.
3. Add a webhook endpoint for `https://<worker>/api/webhooks/bachs` with these
   events. Its signing secret is `BACHS_WEBHOOK_SECRET`.

| Event | What it does here |
|---|---|
| `customer.subscription.created` | Starts Premium, if the product is `BACHS_PRODUCT_ID` |
| `customer.subscription.updated` | Follows `status`: `trialing`, `active`, and `past_due` give access; `unpaid` and `paused` don't. Records `cancel_at_period_end` (cancelled in Capann or in Bachs' portal, or undone there) |
| `customer.subscription.deleted` | Ends Premium at once, for good |
| `invoice.paid` | Extends a known subscription. Bachs promises no other event for a renewal |
| `checkout.completed` | Adds the days bought with Pay-per-day to the address the checkout was made for, after any access already paid for. They end on time, without a grace period |

A refund doesn't end access: cancel the subscription as well. Days bought once run out on their own.

The sandbox and live share nothing: going live means new products, a new key, and
a new endpoint, so all four values change together. Subscriptions made in the sandbox
stay in KV until they end, so delete them (`npx wrangler kv key list --binding
SUBSCRIPTIONS --remote`, then `key delete`).

Bachs retries a delivery after a `5xx` or a timeout, but not after a `4xx`, and
turns an endpoint off when every delivery fails for three days. Missed events can
be sent again from its dashboard.

Rotating `JWT_SECRET` signs everyone out. That's the only way to revoke
sessions, since tokens are stateless.

### R2 lifecycle (`r2-lifecycle.json`)

| Rule | Prefix | Action |
|---|---|---|
| `expire-recordings-7d` | `recordings/` | delete after 604,800 s (7 days); abort unfinished multipart uploads after 1 day |
| `expire-owner-index-7d` | `owners/` | delete index markers after 7 days |

There's no cron or cleanup Worker. R2 applies lifecycle rules asynchronously,
usually within a day of the threshold, so the Worker itself treats anything
older than 7 days as expired: `/r/…` returns `410`, and the list drops it. Links
stop working at exactly 7 days, even if the bytes linger a little longer.

Apply with `npm run lifecycle:apply`, or via the Cloudflare API
(`PUT /accounts/{account_id}/r2/buckets/capann-recordings/lifecycle` with the
same JSON). Check with `npx wrangler r2 bucket lifecycle list capann-recordings`.

## Local development and tests

```bash
cp .dev.vars.example .dev.vars        # console email, localhost site
npx wrangler dev --port 8799 > .wrangler-dev.log 2>&1 &
npm run test:e2e                      # against local KV/R2/Durable Objects
npm run typecheck
```

With `EMAIL_TRANSPORT=console`, magic links are printed to the dev server's
output instead of emailed. Production uses `"resend"` from `wrangler.jsonc`.

`scripts/fake-bachs.mjs` stands in for Bachs in both suites: it answers the
checkout request and sends webhooks signed the documented way. Running a suite
more than twice in 15 minutes hits the per-IP email limit; add
`--persist-to <empty folder>` to `wrangler dev` to start fresh.

## Confirm before launch

**Bachs.** `src/bachs.ts` follows Bachs' documentation and its sample payloads,
and a monthly purchase in the sandbox turned Premium on (December 2026). Still
to see with real events: a cancellation, a renewal, and a Pay-per-day purchase.

**Email provider.** Resend is used because it's a single `fetch` call. Swapping
providers only touches `sendMagicLink` in `src/email.ts`.

## Where this departs from the original spec, and why

- **Uploads check KV, not only the token's `paid` claim.** A session lasts 30
  days, so a `paid: true` token would let a cancelled subscriber keep
  uploading for up to a month. KV is the source of truth; the claim is a UI
  hint, refreshed with `GET /api/auth/session`.
- **Link recovery lists a per-owner index, not the whole bucket.** Filtering
  `R2.list()` on `customMetadata.owner` means paging through *every* user's
  recordings on each request. Each upload also writes an empty marker under
  `owners/<sha256(email)>/`, so recovery lists only that prefix. Recordings
  still carry `customMetadata.owner` as specified.
- **Links are served by the Worker (`/r/<uuid>.webm`), not a public bucket.**
  This enforces the 7-day cutoff exactly, serves seekable `206` ranges, and
  keeps the bucket private. Object keys are still `recordings/<uuid>.webm`.
- **Rate limits use a Durable Object, not KV.** KV is eventually consistent and
  has no atomic increment, so a burst of requests could exceed "max 3".
  A per-IP cap of 10 per 15 minutes was added: a per-email limit alone still
  lets one client email thousands of different addresses.
- **Tokens are signed (HS256), not encrypted.** They hold only the email, a
  paid flag, and an expiry, all of which their holder already knows.
- **Multipart upload** was added alongside `/api/upload` because of the 100 MB
  request cap.

## Notes for the website and extension work

- **`/verify`**: email security scanners can open links before the user does.
  Have the page exchange the token on a button click ("Continue to Capann")
  rather than on load, or a scanner can spend the single-use token.
- **Token hand-off** (implemented in the extension, `src/background/premium.ts`):
  send `{ kind: "capann-session", token }` with
  `chrome.runtime.sendMessage(extensionId, …)`. The premium build lists
  `siteUrl` under `externally_connectable`, and only that origin is accepted.
  The reply is `{ ok: true, email, paid }` or `{ ok: false, error }`.
  `{ kind: "capann-ping" }` → `{ ok, edition, version }` detects the extension;
  `{ kind: "capann-refresh" }` re-checks `paid` after checkout.
- **The extension needs the Worker's origin** in `host_permissions`. Capann
  already has `<all_urls>`. Its client is `@capann/api-client`
  (`packages/api-client`) plus `apps/extension/src/offscreen/uploader.ts`;
  `npm run test:premium` (from the repo root) runs them against `wrangler dev`.

## The shared contract

Every request and response shape, error code, route path, and limit lives in
`@capann/contract` (`packages/contract/src/index.ts`), which both this Worker
and the extension import. Responses here are checked with
`satisfies <ContractType>`, and `HttpError` accepts only an `ApiErrorCode`, so a
change on one side breaks the others' typecheck (the extension's, and the
website's Premium helpers in `apps/website/src/premium/`). Change the contract
first.

## Files

```
src/index.ts           router, CORS, error handling
src/env.ts             bindings, vars, and secrets
src/tokens.ts          token purposes, lifetimes, issue/verify
src/jwt.ts             HS256 on Web Crypto
src/rate-limiter.ts    Durable Object: sliding-window limits, single-use claims
src/email.ts           email normalization, magic-link email (Resend)
src/subscriptions.ts   KV subscription state: applying events, who has access
src/bachs.ts           everything Bachs: signature, events, checkout
src/storage.ts         R2 key layout, retention, index
src/routes/            auth, billing, upload, links, media handlers
r2-lifecycle.json      7-day expiry rules
scripts/e2e.mjs        end-to-end test against wrangler dev
scripts/fake-bachs.mjs Bachs' stand-in for the end-to-end tests

../../packages/contract   shared shapes, codes, routes, limits (imported as @capann/contract)
```
