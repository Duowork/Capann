/**
 * @capann/api-client
 *
 * A small client for the API's JSON routes, built on Fetchfully. Shapes come
 * from @capann/contract, so a route change that breaks a caller fails typecheck.
 *
 * Runs anywhere with fetch: the extension's service worker and side panel
 * (extension pages are CORS-exempt for hosts in `host_permissions`; content
 * scripts are not, so the page never calls this), the website's Premium pages,
 * and Node in tests. Requests send no cookies, use no cache, and send no
 * referrer: auth is always the bearer token, and a token in a page URL must
 * not leak. They carry only Authorization and Content-Type, the two headers
 * the API's CORS allows. Nothing is retried: POST routes send emails and spend
 * single-use tokens. Recording uploads are not here: they need upload progress,
 * which only XMLHttpRequest reports, so they live in the extension's offscreen
 * uploader. A screenshot is small enough to send in one plain request
 * (`uploadScreenshot`).
 */

import { Fetchfully, HttpError } from "fetchfully";
import type { RequestMethod } from "fetchfully";
import { API_ROUTES } from "@capann/contract";
import type {
  ApiErrorBody,
  ApiErrorCode,
  CancelPlanResponse,
  CheckoutResponse,
  CheckoutStatusResponse,
  DayCheckoutRequest,
  LinkInfo,
  LinkListResponse,
  MagicLinkPurpose,
  MagicLinkRequest,
  MagicLinkResponse,
  SessionResponse,
  VerifyRequest,
} from "@capann/contract";

/** Errors that never reached the API, or came back unreadable. */
export type ClientErrorCode = "NETWORK" | "SERVER";

/**
 * A failed call. `code` is the API's error code, "NETWORK" when no response
 * arrived, or "SERVER" when the response wasn't a readable error. `message`
 * is the API's user-safe text when there is one.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode | ClientErrorCode,
    message: string,
    readonly retryAfter?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const SERVER_TROUBLE = "Capann's server had a problem. Try again in a moment.";
const NO_CONNECTION = "Couldn't reach Capann. Check your connection and try again.";

/** The ApiError for an error response's body, already parsed. */
function errorFromBody(
  status: number,
  body: unknown,
  retryAfter: number | undefined,
  fallbackMessage: string,
): ApiError {
  const error = (body as Partial<ApiErrorBody> | null | undefined)?.error;
  return new ApiError(
    status,
    error?.code ?? "SERVER",
    error?.message ?? fallbackMessage,
    retryAfter,
  );
}

/**
 * The ApiError for a non-success response. Shared by `apiFetch` and by
 * clients with their own transport (the extension's uploader), so every
 * caller reads error bodies the same way.
 */
export function apiErrorFrom(
  status: number,
  bodyText: string,
  retryAfter?: number,
  fallbackMessage = SERVER_TROUBLE,
): ApiError {
  let body: unknown;
  try {
    body = JSON.parse(bodyText);
  } catch {
    // Not JSON (a proxy's error page, for instance): a server error.
  }
  return errorFromBody(status, body, retryAfter, fallbackMessage);
}

const REQUEST_TIMEOUT_MS = 15_000;

/** One instance for every call; `baseURL` is per call because callers pass the API's URL. */
const api = Fetchfully.create({
  credentials: "omit",
  httpCache: "no-store",
  referrerPolicy: "no-referrer",
  timeout: REQUEST_TIMEOUT_MS,
  readErrorBody: true,
});

/** Per-call options every helper accepts. */
export interface RequestOptions {
  /**
   * Cancels the request (a page unmounting, say). A cancelled call rejects
   * with the signal's own AbortError, not an ApiError, so callers can ignore it.
   */
  signal?: AbortSignal;
}

export async function apiFetch<T>(
  apiUrl: string,
  path: string,
  init: {
    method?: RequestMethod;
    token?: string;
    json?: object;
  } & RequestOptions = {},
): Promise<T> {
  const response = await api<T>({
    baseURL: apiUrl,
    path,
    method: init.method ?? "GET",
    headers: { Authorization: init.token ? `Bearer ${init.token}` : undefined },
    body: init.json,
    signal: init.signal,
  });
  if (response.isSuccess) {
    // Fetchfully hands back a non-JSON success (a captive portal's page, say)
    // as text: it isn't the API's answer.
    if (!/json/i.test(response.headers?.get("content-type") ?? "")) {
      throw new ApiError(response.statusCode ?? 0, "SERVER", SERVER_TROUBLE);
    }
    return response.data;
  }
  // The caller cancelled: not a failure of Capann's. Fetchfully reports a
  // CancelError; callers expect their own signal's reason.
  if (init.signal?.aborted) throw init.signal.reason;
  const { error } = response;
  if (error instanceof HttpError) {
    const status = Number(error.status);
    const retryAfter = Number(response.headers?.get("retry-after")) || undefined;
    // A body Fetchfully couldn't parse as JSON comes back as text.
    throw typeof error.body === "string"
      ? apiErrorFrom(status, error.body, retryAfter)
      : errorFromBody(status, error.body, retryAfter, SERVER_TROUBLE);
  }
  // A success whose JSON didn't parse.
  if (error instanceof SyntaxError) {
    throw new ApiError(response.statusCode ?? 0, "SERVER", SERVER_TROUBLE);
  }
  // NetworkError, TimeoutError, CorsError, or a connection dropped mid-body.
  throw new ApiError(0, "NETWORK", NO_CONNECTION);
}

/** Emails a sign-in link (`/verify`) or a link-recovery link (`/view-my-links`). */
export function requestMagicLink(
  apiUrl: string,
  email: string,
  purpose: MagicLinkPurpose,
  options: RequestOptions = {},
): Promise<MagicLinkResponse> {
  return apiFetch(apiUrl, API_ROUTES.magicLink, {
    ...options,
    method: "POST",
    json: { email, purpose } satisfies MagicLinkRequest,
  });
}

/**
 * Emails a sign-in link that goes on to checkout
 * (`/verify?token=…&next=checkout`): the monthly subscription, or with `days`,
 * Pay-per-day (`&days=N`). The website's pricing uses it when Capann isn't
 * signed in in the browser.
 */
export function requestCheckoutLink(
  apiUrl: string,
  email: string,
  options: RequestOptions & { days?: number } = {},
): Promise<MagicLinkResponse> {
  const { days, ...rest } = options;
  return apiFetch(apiUrl, API_ROUTES.magicLink, {
    ...rest,
    method: "POST",
    json: {
      email,
      purpose: "login",
      next: "checkout",
      ...(days === undefined ? {} : { days }),
    } satisfies MagicLinkRequest,
  });
}

/** Exchanges a login link's token (once) for a 30-day session. The website's `/verify` uses it. */
export function exchangeLoginToken(
  apiUrl: string,
  token: string,
  options: RequestOptions = {},
): Promise<SessionResponse> {
  return apiFetch(apiUrl, API_ROUTES.verify, {
    ...options,
    method: "POST",
    json: { token } satisfies VerifyRequest,
  });
}

/** Re-reads `paid` from the subscription record. Keeps the original expiry. */
export function getSession(
  apiUrl: string,
  token: string,
  options: RequestOptions = {},
): Promise<SessionResponse> {
  return apiFetch(apiUrl, API_ROUTES.session, { ...options, token });
}

/**
 * Stops Premium for the signed-in email (Capann's Settings): the subscription
 * at the end of its paid month, days at once. `NOTHING_TO_CANCEL` when there
 * is neither. Answers with what is left.
 */
export function cancelPlan(
  apiUrl: string,
  token: string,
  options: RequestOptions = {},
): Promise<CancelPlanResponse> {
  return apiFetch(apiUrl, API_ROUTES.cancelPlan, { ...options, method: "POST", token });
}

/** Bachs checkout URL for the signed-in email. */
export function startCheckout(
  apiUrl: string,
  token: string,
  options: RequestOptions = {},
): Promise<CheckoutResponse> {
  return apiFetch(apiUrl, API_ROUTES.checkout, { ...options, method: "POST", token });
}

/**
 * Bachs checkout URL for a number of days, paid once, for the signed-in email:
 * Capann's own session, or the one the website's `/verify` exchanges from an
 * emailed checkout link.
 */
export function startDayCheckout(
  apiUrl: string,
  token: string,
  days: number,
  options: RequestOptions = {},
): Promise<CheckoutResponse> {
  return apiFetch(apiUrl, API_ROUTES.dayCheckout, {
    ...options,
    method: "POST",
    token,
    json: { days } satisfies DayCheckoutRequest,
  });
}

/** Whether a checkout has been paid, for the website's `/upgraded`. Needs no session. */
export function checkoutStatus(
  apiUrl: string,
  checkoutId: string,
  options: RequestOptions = {},
): Promise<CheckoutStatusResponse> {
  const query = new URLSearchParams({ checkout_id: checkoutId });
  return apiFetch(apiUrl, `${API_ROUTES.checkoutStatus}?${query}`, options);
}

/**
 * The live links for a session or a links token (the website's
 * `/view-my-links`), newest first.
 */
export function listLinks(
  apiUrl: string,
  token: string,
  options: RequestOptions = {},
): Promise<LinkListResponse> {
  return apiFetch(apiUrl, API_ROUTES.links, { ...options, token });
}

const UPLOAD_TIMEOUT_MS = 60_000;

/**
 * Shares a screenshot (a PNG Blob) as a 7-day link. Plain `fetch`, because the
 * body is binary: errors are read the same way as every other route's.
 */
export async function uploadScreenshot(
  apiUrl: string,
  token: string,
  png: Blob,
  options: RequestOptions = {},
): Promise<LinkInfo> {
  const timeout = AbortSignal.timeout(UPLOAD_TIMEOUT_MS);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  let response: Response;
  try {
    response = await fetch(new URL(API_ROUTES.upload, apiUrl), {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "image/png" },
      body: png,
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      signal,
    });
  } catch {
    if (options.signal?.aborted) throw options.signal.reason;
    throw new ApiError(0, "NETWORK", NO_CONNECTION);
  }
  const text = await response.text().catch(() => "");
  if (!response.ok) {
    const retryAfter = Number(response.headers.get("retry-after")) || undefined;
    throw apiErrorFrom(response.status, text, retryAfter);
  }
  try {
    return JSON.parse(text) as LinkInfo;
  } catch {
    throw new ApiError(response.status, "SERVER", SERVER_TROUBLE);
  }
}
