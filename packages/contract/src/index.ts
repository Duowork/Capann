/**
 * @capann/contract
 *
 * Everything that crosses a boundary between Capann's pieces:
 *
 *   apps/extension  <── HTTP JSON ──>  apps/api  <── HTTP JSON ──  apps/website
 *   apps/website  ── chrome.runtime.sendMessage ──>  apps/extension
 *
 * Every side imports these definitions, so changing a shape on one side fails
 * the others' typecheck instead of shipping a mismatch. (The website is
 * JavaScript; its Premium code is checked against these types through JSDoc.)
 *
 * Rules: types and constants only, no runtime dependencies, and no DOM,
 * chrome, or Workers types (this package's tsconfig loads none), so the
 * browser, the extension, and the Worker can all import it.
 */

// ── Retention and size limits ─────────────────────────────────────────────

/** Shared recordings stay up this long; the API treats anything older as gone. */
export const RETENTION_SECONDS = 7 * 24 * 60 * 60;
export const RETENTION_DAYS = RETENTION_SECONDS / 86_400;

const MiB = 1024 * 1024;

/**
 * The API's default cap for one `POST /api/upload` body (the Worker's
 * `MAX_UPLOAD_BYTES` can lower it). Workers reject request bodies over 100 MB;
 * anything larger goes through the multipart routes.
 */
export const MAX_SINGLE_UPLOAD_BYTES = 95 * MiB;

/** The API's default cap on a whole recording (`MAX_RECORDING_BYTES`). */
export const MAX_RECORDING_BYTES = 2 * 1024 * MiB;

/** The cap on one shared screenshot (a PNG, always sent with `POST /api/upload`). */
export const MAX_SCREENSHOT_BYTES = 25 * MiB;

// ── Price ─────────────────────────────────────────────────────────────────

/**
 * Premium's monthly price in US dollars: what the extension and the website
 * show, and what the API has Bachs charge. Subscriptions keep the price they
 * started with. The website's `index.html` and `public/llms.txt` spell it out.
 */
export const PREMIUM_MONTHLY_USD = 10;

/**
 * Pay-per-day: Premium for a number of days, paid once, without a subscription.
 * `minDays` costs $1, the smallest one-time payment Bachs accepts.
 */
export const PAY_PER_DAY = { usd: 0.5, minDays: 2, maxDays: 30 } as const;

/**
 * Free recordings stop after this many minutes of recorded time (pauses aside)
 * and are saved; Premium has no time limit. The extension enforces it, and the
 * website says it in its copy (apps/website/AGENTS.md lists where).
 */
export const FREE_RECORDING_MINUTES = 3;

// ── Routes ────────────────────────────────────────────────────────────────

/** JSON routes. Errors from any of them are an `ApiErrorBody`. */
export const API_ROUTES = {
  magicLink: "/api/auth/magic-link",
  verify: "/api/auth/verify",
  session: "/api/auth/session",
  checkout: "/api/checkout",
  dayCheckout: "/api/checkout/days",
  checkoutStatus: "/api/checkout/status",
  cancelPlan: "/api/plan/cancel",
  bachsWebhook: "/api/webhooks/bachs",
  upload: "/api/upload",
  multipart: "/api/upload/multipart",
  multipartComplete: "/api/upload/multipart/complete",
  links: "/api/links/list",
  health: "/health",
} as const;

/** `PUT` one part of a multipart upload (1-based). */
export function multipartPartRoute(partNumber: number): string {
  return `${API_ROUTES.multipart}/${partNumber}`;
}

/** Public playback of a recording or screenshot: `/r/<uuid>.<ext>`. */
export const RECORDING_ROUTE_PREFIX = "/r/";

/** What a link holds: a screenshot (`.png`) or a recording (`.webm`, `.mp4`). */
export type LinkKind = "screenshot" | "recording";

/** Reads a link's kind from its address (`/r/<uuid>.png` is a screenshot). */
export function linkKind(url: string): LinkKind {
  return /\.png(?:[?#]|$)/i.test(url) ? "screenshot" : "recording";
}

// ── Sign-in and link recovery ─────────────────────────────────────────────

/** What an emailed link is for. */
export type MagicLinkPurpose = "login" | "links";

/**
 * Website pages the emailed links open (`?token=…`). The API builds the links
 * from these, and the website routes them (apps/website/src/App.jsx).
 */
export const WEBSITE_PATHS: Record<MagicLinkPurpose, string> = {
  login: "/verify",
  links: "/view-my-links",
};

/** Website page checkout returns to after a payment. The API sends it to Bachs. */
export const UPGRADED_PATH = "/upgraded";

/**
 * Where a sign-in link goes after signing in. `checkout`: the website's
 * checkout. The link is the usual `/verify?token=…` with `&next=checkout`
 * (and `&days=N` for Pay-per-day), and its email says it's for checkout.
 */
export type MagicLinkNext = "checkout";

/** `POST /api/auth/magic-link` */
export interface MagicLinkRequest {
  email: string;
  purpose?: MagicLinkPurpose;
  /** Only with the `login` purpose. */
  next?: MagicLinkNext;
  /**
   * Only with `next: "checkout"`: the link opens checkout for these days
   * (within `PAY_PER_DAY`'s limits) instead of the monthly subscription.
   */
  days?: number;
}
/** 202. The same answer whatever the address, so emails can't be probed. */
export interface MagicLinkResponse {
  sent: true;
}

/** `POST /api/auth/verify`: a login link's token, exchanged once. */
export interface VerifyRequest {
  token: string;
}

/**
 * What Premium is paid for now. A subscription comes first: days bought before
 * it are still counted, but don't show. `endsAt` is when the paid time ends.
 * - `monthly`: the subscription. `renews` false means it was cancelled: nothing
 *   more is charged, and Premium ends at `endsAt`.
 * - `days`: bought once with Pay-per-day. They never renew.
 */
export type Plan =
  | { kind: "monthly"; endsAt: string; renews: boolean }
  | { kind: "days"; endsAt: string };

/** `POST /api/auth/verify` and `GET /api/auth/session`: a 30-day session. */
export interface SessionResponse {
  token: string;
  email: string;
  /** Whether Premium was paid for when this token was issued. */
  paid: boolean;
  /** What it was paid for then, or null when it wasn't. */
  plan: Plan | null;
  expiresAt: string;
}

/**
 * `POST /api/plan/cancel`, with a session: stops Premium for the signed-in
 * address (Capann's Settings). A subscription is cancelled at the end of the
 * paid month: nothing more is charged, and Premium lasts until then. Days end
 * at once, without a refund. `NOTHING_TO_CANCEL` (409) when there is neither.
 * Answers with what is left.
 */
export interface CancelPlanResponse {
  paid: boolean;
  plan: Plan | null;
}

/**
 * `POST /api/checkout`, with a session: the monthly subscription for the
 * signed-in address. The extension's Upgrade uses it, and the website's
 * `/verify?…&next=checkout` with the session it has just exchanged.
 * `ALREADY_PAID` (409) when the address already has a subscription, so nobody
 * pays twice: refresh the session instead. Days bought once don't count, so
 * they can be followed by a subscription.
 */
export interface CheckoutResponse {
  /** Bachs' hosted checkout, for this customer only. It expires after an hour. */
  url: string;
}

/**
 * `POST /api/checkout/days`, with a session, answered with a
 * `CheckoutResponse`: days for the signed-in address, paid once. Capann asks
 * with its own session (`capann-day-checkout`), and the website's
 * `/verify?…&next=checkout&days=N` with the one it has just exchanged.
 * `ALREADY_PAID` (409) when the address has a subscription: days can only be
 * bought once it has ended, so nobody pays for days they can't use yet.
 */
export interface DayCheckoutRequest {
  /** A whole number within `PAY_PER_DAY`'s limits. */
  days: number;
}

/**
 * `GET /api/checkout/status?checkout_id=…`, without a session: whether a
 * checkout has been paid, for the page it returns to (`UPGRADED_PATH`; Bachs
 * adds `checkout_id`). True once Bachs' webhook has said so, for a day. False
 * means not yet, or an unknown checkout. It gives no access and names no one.
 */
export interface CheckoutStatusResponse {
  paid: boolean;
}

// ── Links and uploads ─────────────────────────────────────────────────────

/**
 * A shared recording or screenshot (`linkKind(url)` tells which). Returned by
 * both upload routes and listed by `/api/links/list`.
 */
export interface LinkInfo {
  id: string;
  url: string;
  /** Bytes. */
  size: number;
  uploadedAt: string;
  expiresAt: string;
}

export interface LinkListItem extends LinkInfo {
  remainingSeconds: number;
}

/** `GET /api/links/list`, newest first, expired links already removed. */
export interface LinkListResponse {
  email: string;
  /** Server time, so clients can correct countdowns for clock skew. */
  now: string;
  retentionSeconds: number;
  items: LinkListItem[];
}

/** `POST /api/upload/multipart` */
export interface MultipartCreateRequest {
  contentType: string;
}
/** 201. Parts and completion use `uploadToken`, not the session. */
export interface MultipartCreateResponse {
  uploadToken: string;
  /** Every part but the last must be exactly this many bytes. */
  partSize: number;
  maxParts: number;
  expiresAt: string;
}

export interface UploadedPart {
  partNumber: number;
  etag: string;
}

/** `POST /api/upload/multipart/complete` */
export interface MultipartCompleteRequest {
  parts: UploadedPart[];
}

// ── Errors ────────────────────────────────────────────────────────────────

/** Every error code the API sends. `message` alongside it is safe to show. */
export type ApiErrorCode =
  // 400
  | "EMPTY_BODY"
  | "INVALID_DAYS"
  | "INVALID_EMAIL"
  | "INVALID_JSON"
  | "INVALID_PART"
  | "INVALID_PARTS"
  | "INVALID_PURPOSE"
  | "INVALID_NEXT"
  | "UPLOAD_INCOMPLETE"
  // 401
  | "INVALID_SIGNATURE"
  | "INVALID_TOKEN"
  | "MISSING_TOKEN"
  | "TOKEN_EXPIRED"
  | "TOKEN_USED"
  | "WRONG_TOKEN"
  // 402
  | "PAYMENT_REQUIRED"
  // 404, 405, 409, 410, 411
  | "ALREADY_PAID"
  | "NOTHING_TO_CANCEL"
  | "NOT_FOUND"
  | "METHOD_NOT_ALLOWED"
  | "UPLOAD_NOT_FOUND"
  | "LINK_EXPIRED"
  | "LENGTH_REQUIRED"
  // 413: too big; USE_MULTIPART means "retry with the multipart routes"
  | "BODY_TOO_LARGE"
  | "PART_TOO_LARGE"
  | "RECORDING_TOO_LARGE"
  | "USE_MULTIPART"
  // 415, 429
  | "UNSUPPORTED_TYPE"
  | "RATE_LIMITED"
  // 5xx
  | "CHECKOUT_FAILED"
  | "CHECKOUT_NOT_CONFIGURED"
  | "CANCEL_FAILED"
  | "INTERNAL"
  | "UPLOAD_FAILED"
  | "EMAIL_FAILED";

/** The body of every API error response. 429s also carry `Retry-After`. */
export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string };
}

// ── Website → extension ───────────────────────────────────────────────────

export type Edition = "free" | "premium";

/**
 * Sent by the website with `chrome.runtime.sendMessage(extensionId, …)` from a
 * page on the origin the premium manifest lists in `externally_connectable`.
 */
export type WebsiteToExtensionMessage =
  | { kind: "capann-ping" }
  | { kind: "capann-session"; token: string }
  | { kind: "capann-refresh" }
  | { kind: "capann-checkout" }
  | { kind: "capann-day-checkout"; days: number };

export type ExtensionReplyFailure = { ok: false; error: string; retryAfter?: number };

/** Reply to `capann-ping`: whether (and which) Capann is installed. */
export type PingReply = { ok: true; edition: Edition; version: string } | ExtensionReplyFailure;

/** Reply to `capann-session`: the extension confirmed the token and stored it. */
export type SessionReply = { ok: true; email: string; paid: boolean } | ExtensionReplyFailure;

/** Reply to `capann-refresh`: `paid` re-checked (after checkout). */
export type RefreshReply = { ok: true; signedIn: boolean; paid: boolean } | ExtensionReplyFailure;

/**
 * Reply to `capann-checkout` and `capann-day-checkout`: a checkout for the
 * address Capann is signed in with. The website's "Get Premium" asks for the
 * monthly subscription (`POST /api/checkout`), its Pay button for days
 * (`POST /api/checkout/days`). Days are a message of their own, so a Capann
 * that doesn't know them answers "Unknown request." instead of opening the
 * monthly checkout.
 * `signed-out`: no session here, so the website goes on without Capann.
 * `already-paid`: the address already has a subscription, so there is nothing
 * to buy (days can only be bought once it has ended).
 */
export type CheckoutReply =
  | { ok: true; status: "checkout"; url: string }
  | { ok: true; status: "signed-out" | "already-paid" }
  | ExtensionReplyFailure;

/** The reply type for a given website message. */
export type ReplyTo<M extends WebsiteToExtensionMessage> = M extends { kind: "capann-ping" }
  ? PingReply
  : M extends { kind: "capann-session" }
    ? SessionReply
    : M extends { kind: "capann-checkout" } | { kind: "capann-day-checkout" }
      ? CheckoutReply
      : RefreshReply;
