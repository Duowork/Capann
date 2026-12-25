// End-to-end check against `wrangler dev` (local KV/R2/DO, console email).
//
//   cp .dev.vars.example .dev.vars
//   npx wrangler dev --port 8799 > .wrangler-dev.log 2>&1 &
//   npm run test:e2e
//
// Magic links are read from the dev server's log (EMAIL_TRANSPORT=console).
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { CHECKOUT_URL, ONE_TIME_PRODUCT_ID, PRODUCT_ID, WEBHOOK_SECRET, checkoutCompleted, deliver, invoicePaid, startFakeBachs, subscriptionEvent } from "./fake-bachs.mjs";

const BASE = "http://127.0.0.1:8799";
const LOG = process.env.CAPANN_DEV_LOG ?? new URL("../.wrangler-dev.log", import.meta.url).pathname;
const email = `Tester+${randomUUID().slice(0, 8)}@Example.com`;
const normalized = email.toLowerCase();
let failures = 0;
const ok = (cond, msg, extra = "") => {
  console.log(`${cond ? "ok  " : "FAIL"} ${msg}${extra ? `  (${extra})` : ""}`);
  if (!cond) failures++;
};
const call = async (method, path, { token, json, body, headers = {} } = {}) => {
  const h = { ...headers };
  if (token) h.authorization = `Bearer ${token}`;
  if (json !== undefined) h["content-type"] = "application/json";
  const res = await fetch(BASE + path, { method, headers: h, body: json !== undefined ? JSON.stringify(json) : body });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, headers: res.headers, text };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function linkFromLog(kind) {
  for (let i = 0; i < 40; i++) {
    const lines = readFileSync(LOG, "utf8").split("\n").filter((l) => l.includes(`${kind} link for ${normalized}`));
    if (lines.length) return lines.at(-1).split(": ").at(-1).trim();
    await sleep(250);
  }
  throw new Error(`no ${kind} link in log`);
}
const webhook = async (event, options) => {
  const res = await deliver(BASE, event, options);
  return { status: res.status, data: await res.json() };
};
const bachs = await startFakeBachs();

// --- Auth
let r = await call("POST", "/api/auth/magic-link", { json: { email: "not-an-email" } });
ok(r.status === 400 && r.data.error.code === "INVALID_EMAIL", "rejects invalid email");
r = await call("POST", "/api/auth/magic-link", { json: { email } });
ok(r.status === 202, "magic link accepted", r.status);
const loginLink = await linkFromLog("login");
ok(loginLink.startsWith("http://localhost:5173/verify?token="), "login link points at /verify");
const loginToken = new URL(loginLink).searchParams.get("token");

r = await call("POST", "/api/auth/verify", { json: { token: loginToken } });
ok(r.status === 200 && r.data.email === normalized && r.data.paid === false && r.data.token, "verify -> session (unpaid, normalized email)", JSON.stringify(r.data).slice(0, 80));
let session = r.data.token;
const firstExpiry = r.data.expiresAt;
const days = (Date.parse(firstExpiry) - Date.now()) / 86400000;
ok(days > 29.9 && days <= 30, "session lasts 30 days", days.toFixed(3));

r = await call("POST", "/api/auth/verify", { json: { token: loginToken } });
ok(r.status === 401 && r.data.error.code === "TOKEN_USED", "login link is single-use");

// --- Checkout links: the website's checkout for an address it can't sign in
const buyer = `buyer-${randomUUID().slice(0, 8)}@example.com`;
r = await call("POST", "/api/auth/magic-link", { json: { email: buyer, next: "elsewhere" } });
ok(r.status === 400 && r.data.error.code === "INVALID_NEXT", "unknown next refused");
r = await call("POST", "/api/auth/magic-link", { json: { email: buyer, purpose: "links", next: "checkout" } });
ok(r.status === 400 && r.data.error.code === "INVALID_NEXT", "next only on a sign-in link");
r = await call("POST", "/api/auth/magic-link", { json: { email: buyer, next: "checkout" } });
ok(r.status === 202 && r.data.sent === true, "checkout link: the same answer as any sign-in link");
let checkoutLink;
for (let i = 0; i < 40 && !checkoutLink; i++) {
  checkoutLink = readFileSync(LOG, "utf8").split("\n").find((l) => l.includes(`checkout link for ${buyer}`))?.split(": ").at(-1).trim();
  if (!checkoutLink) await sleep(250);
}
const checkoutUrl = new URL(checkoutLink ?? "http://invalid/");
ok(checkoutUrl.origin === "http://localhost:5173" && checkoutUrl.pathname === "/verify" && checkoutUrl.searchParams.get("next") === "checkout", "checkout link is /verify with next=checkout", checkoutLink);
r = await call("POST", "/api/auth/verify", { json: { token: checkoutUrl.searchParams.get("token") } });
ok(r.status === 200 && r.data.email === buyer && r.data.paid === false, "checkout link's token is an ordinary sign-in token");
r = await call("POST", "/api/checkout", { token: r.data.token });
ok(r.status === 200 && r.data.url === CHECKOUT_URL && bachs.requests.at(-1).body.customer.email === buyer, "its session opens checkout for that address");

// Pay-per-day's: the same link with the days.
const dayBuyer = `days-${randomUUID().slice(0, 8)}@example.com`;
for (const bad of [{ days: 5 }, { next: "checkout", days: 31 }, { next: "checkout", days: "5" }]) {
  r = await call("POST", "/api/auth/magic-link", { json: { email: dayBuyer, ...bad } });
  ok(r.status === 400 && r.data.error.code === "INVALID_DAYS", `checkout link with ${JSON.stringify(bad)} refused`, r.data.error?.message);
}
r = await call("POST", "/api/auth/magic-link", { json: { email: dayBuyer, next: "checkout", days: 5 } });
ok(r.status === 202 && r.data.sent === true, "days checkout link: the same answer");
let dayLink;
for (let i = 0; i < 40 && !dayLink; i++) {
  dayLink = readFileSync(LOG, "utf8").split("\n").find((l) => l.includes(`checkout link for ${dayBuyer}`))?.split(": ").at(-1).trim();
  if (!dayLink) await sleep(250);
}
const dayUrl = new URL(dayLink ?? "http://invalid/");
ok(dayUrl.pathname === "/verify" && dayUrl.searchParams.get("next") === "checkout" && dayUrl.searchParams.get("days") === "5",
  "days checkout link is /verify with next=checkout&days=5", dayLink);
r = await call("POST", "/api/auth/verify", { json: { token: dayUrl.searchParams.get("token") } });
r = await call("POST", "/api/checkout/days", { token: r.data.token, json: { days: 5 } });
const dayOrder = bachs.requests.at(-1).body;
ok(r.status === 200 && dayOrder.customer?.email === dayBuyer && dayOrder.metadata?.capann_email === dayBuyer,
  "its session opens checkout for days, for that address", JSON.stringify(dayOrder.metadata));

r = await call("POST", "/api/auth/verify", { json: { token: session } });
ok(r.status === 401 && r.data.error.code === "WRONG_TOKEN", "session token rejected as login token");

const [h, p, s] = session.split(".");
const forged = JSON.parse(Buffer.from(p, "base64url").toString());
forged.paid = true;
const tampered = `${h}.${Buffer.from(JSON.stringify(forged)).toString("base64url")}.${s}`;
r = await call("GET", "/api/auth/session", { token: tampered });
ok(r.status === 401 && r.data.error.code === "INVALID_TOKEN", "tampered token rejected");
const noneHeader = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
r = await call("GET", "/api/auth/session", { token: `${noneHeader}.${p}.` });
ok(r.status === 401, "alg:none token rejected");

// --- Billing gate
const tinyWebm = Buffer.from("1a45dfa3", "hex");
r = await call("POST", "/api/upload", { token: session, body: tinyWebm, headers: { "content-type": "video/webm" } });
ok(r.status === 402 && r.data.error.code === "PAYMENT_REQUIRED", "unpaid upload -> 402");

r = await call("POST", "/api/checkout", { token: session });
ok(r.status === 200 && r.data.url === CHECKOUT_URL, "checkout returns Bachs' URL", r.data.url);
const sent = bachs.requests.at(-1);
ok(sent.path === "POST /v1/checkout-sessions" && sent.body.customer.email === normalized
  && sent.body.product_cart[0].product_id === PRODUCT_ID, "checkout is for this email and the Premium product");
const { pricing } = sent.body.product_cart[0];
ok(pricing?.price_type === "fixed" && pricing.amount === "10.00"
  && sent.body.billing_currency === "USD", "the customer can't change the price");
ok(sent.body.customer_bears_fee === false, "Bachs' fee isn't added to the price");
ok(!("success_url" in sent.body), "no localhost return address (Bachs refuses it)");
bachs.failNext = true;
r = await call("POST", "/api/checkout", { token: session });
ok(r.status === 502 && r.data.error.code === "CHECKOUT_FAILED" && !/key/i.test(r.data.error.message), "Bachs error -> 502 without its details");

// --- Webhook signature
const created = subscriptionEvent("created", { email });
r = await webhook(created, { secrets: ["wrong-secret"] });
ok(r.status === 401 && r.data.error.code === "INVALID_SIGNATURE", "webhook with bad signature rejected");
r = await webhook(created, { tamper: true });
ok(r.status === 401, "webhook with a changed body rejected");
r = await webhook(created, { age: 301 });
ok(r.status === 401, "webhook signed over 5 minutes ago rejected");
r = await call("POST", "/api/webhooks/bachs", { json: created });
ok(r.status === 401, "unsigned webhook rejected");

// --- Subscription events. `paid` re-reads the session, as the extension does.
const paid = async () => (await call("GET", "/api/auth/session", { token: session })).data.paid;
const T = Date.now();
r = await webhook({ ...created, type: "invoice.created" });
ok(r.status === 200 && r.data.applied === false, "unrelated event acknowledged, ignored");
r = await webhook(subscriptionEvent("created", { email, id: "sub_other", product: "prod_other" }));
ok(r.data.applied === false && !(await paid()), "another product doesn't start Premium");
r = await webhook(invoicePaid({ email, id: "sub_other" }));
ok(r.data.applied === false && !(await paid()), "another product's invoice doesn't either");
r = await webhook(invoicePaid({ email, id: null }));
ok(r.status === 200 && r.data.applied === false, "one-off invoice ignored");
r = await webhook({ ...created, data: { ...created.data, customer: {} } });
ok(r.status === 500, "unreadable subscription event fails, so Bachs retries it");

// What a checkout sends, at once and to one KV key.
const burst = await Promise.all([
  webhook(subscriptionEvent("created", { email, at: T })),
  webhook(invoicePaid({ email, at: T + 1 })),
  // Signed with two secrets, as while one is being rotated; ours is the second.
  webhook(subscriptionEvent("updated", { email, at: T + 2 }), { secrets: ["new-secret", WEBHOOK_SECRET] }),
]);
ok(burst.every((b) => b.status === 200) && (await paid()), "checkout's events together -> paid");
r = await call("POST", "/api/checkout", { token: session });
ok(r.status === 409 && r.data.error.code === "ALREADY_PAID", "checkout refused when already paid");
r = await call("POST", "/api/checkout/days", { token: session, json: { days: 5 } });
ok(r.status === 409 && r.data.error.code === "ALREADY_PAID", "days through Capann refused during a subscription", r.data.error?.message);

r = await webhook(subscriptionEvent("updated", { email, at: T + 10, status: "past_due" }));
ok(r.data.applied && (await paid()), "past_due keeps access while Bachs retries");
r = await webhook(subscriptionEvent("updated", { email, at: T + 20, status: "unpaid" }));
ok(r.data.applied && !(await paid()), "unpaid removes access");
r = await webhook(subscriptionEvent("updated", { email, at: T + 15 }));
ok(r.data.applied === false && !(await paid()), "late, older event ignored");
r = await webhook(invoicePaid({ email, at: T + 30 }));
ok(r.data.applied && (await paid()), "a later payment brings access back");

// Renewals: only invoice.paid is promised for them.
const renewing = { email, id: "sub_renew" };
await webhook(subscriptionEvent("updated", { email, at: T + 40, status: "paused" }));
await webhook(subscriptionEvent("created", { ...renewing, at: T + 40, days: -9 }));
ok(await paid(), "9 days past the period: still in the grace period");
await webhook(subscriptionEvent("created", { email, id: "sub_lapsed", at: T + 40, days: -11 }));
await webhook(subscriptionEvent("deleted", { ...renewing, at: T + 50 }));
ok(!(await paid()), "11 days past the period without a renewal: access is over");
r = await webhook(invoicePaid({ email, id: "sub_lapsed", at: T + 60 }));
ok(r.data.applied && (await paid()), "renewal invoice extends access");
await webhook(subscriptionEvent("deleted", { email, id: "sub_lapsed", at: T + 70 }));
ok(!(await paid()), "deleted removes access at once, with paid days left");

r = await webhook(subscriptionEvent("updated", { email, at: T + 80 }));
ok(r.data.applied && (await paid()), "first subscription active again");

r = await call("GET", "/api/auth/session", { token: session });
ok(r.status === 200 && r.data.paid === true && r.data.expiresAt === firstExpiry, "refresh: paid=true, same expiry", r.data.expiresAt);
session = r.data.token;

// --- Single upload
r = await call("POST", "/api/upload", { token: session, body: tinyWebm, headers: { "content-type": "text/html" } });
ok(r.status === 415, "non-video upload rejected", r.status);
const video = Buffer.alloc(300_000, 7);
video.write("1a45dfa3", 0, "hex");
r = await call("POST", "/api/upload", { token: session, body: video, headers: { "content-type": "video/webm;codecs=vp9,opus" } });
ok(r.status === 201 && /\/r\/[0-9a-f-]{36}\.webm$/.test(r.data.url) && r.data.size === video.length, "single upload -> 201 link", r.data.url);
const single = r.data;
const expiresIn = (Date.parse(single.expiresAt) - Date.parse(single.uploadedAt)) / 86400000;
ok(expiresIn === 7, "link expires 7 days after upload", expiresIn);

let res = await fetch(single.url);
let buf = Buffer.from(await res.arrayBuffer());
ok(res.status === 200 && buf.equals(video) && res.headers.get("content-type") === "video/webm", "GET link returns the exact bytes as video/webm");
ok(res.headers.get("x-content-type-options") === "nosniff" && res.headers.get("accept-ranges") === "bytes", "playback headers set");
res = await fetch(single.url, { headers: { range: "bytes=100-199" } });
buf = Buffer.from(await res.arrayBuffer());
ok(res.status === 206 && res.headers.get("content-range") === `bytes 100-199/${video.length}` && buf.equals(video.subarray(100, 200)), "Range -> 206 with correct slice", res.headers.get("content-range"));
res = await fetch(single.url, { headers: { range: "bytes=-50" } });
buf = Buffer.from(await res.arrayBuffer());
ok(res.status === 206 && res.headers.get("content-range") === `bytes ${video.length - 50}-${video.length - 1}/${video.length}` && buf.length === 50, "suffix Range -> 206", res.headers.get("content-range"));
res = await fetch(single.url, { method: "HEAD" });
ok(res.status === 200 && res.headers.get("content-length") === String(video.length), "HEAD returns length");
res = await fetch(single.url, { headers: { "if-none-match": res.headers.get("etag") } });
ok(res.status === 304, "If-None-Match -> 304", res.status);
res = await fetch(`${BASE}/r/${randomUUID()}.webm`);
ok(res.status === 404, "unknown id -> 404");
res = await fetch(`${BASE}/r/../owners/x`);
ok(res.status === 404, "path tricks -> 404", res.status);

// --- Screenshots: PNG through the single upload, served as image/png
const png = Buffer.alloc(40_000, 3);
png.write("89504e470d0a1a0a", 0, "hex");
r = await call("POST", "/api/upload", { token: session, body: png, headers: { "content-type": "image/png" } });
ok(r.status === 201 && /\/r\/[0-9a-f-]{36}\.png$/.test(r.data.url) && r.data.size === png.length, "screenshot upload -> 201 .png link", r.data.url);
const shot = r.data;
ok((Date.parse(shot.expiresAt) - Date.parse(shot.uploadedAt)) / 86400000 === 7, "screenshot link expires after 7 days");
res = await fetch(shot.url);
buf = Buffer.from(await res.arrayBuffer());
ok(res.status === 200 && buf.equals(png) && res.headers.get("content-type") === "image/png" && res.headers.get("x-content-type-options") === "nosniff", "GET screenshot returns the PNG");
r = await call("POST", "/api/upload", { token: session, body: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"), headers: { "content-type": "image/svg+xml" } });
ok(r.status === 415 && r.data.error.code === "UNSUPPORTED_TYPE", "SVG refused", r.status);
r = await call("POST", "/api/upload", { token: session, body: Buffer.alloc(25 * 1024 * 1024 + 1, 1), headers: { "content-type": "image/png" } });
ok(r.status === 413 && r.data.error.code === "BODY_TOO_LARGE", "screenshot over 25 MiB refused", r.status);
r = await call("POST", "/api/upload/multipart", { token: session, json: { contentType: "image/png" } });
ok(r.status === 415, "multipart is for videos only", r.status);

// --- Multipart
r = await call("POST", "/api/upload/multipart", { token: session, json: { contentType: "video/webm" } });
ok(r.status === 201 && r.data.uploadToken && r.data.partSize === 10 * 1024 * 1024, "multipart create", r.status);
const { uploadToken, partSize } = r.data;
r = await call("POST", "/api/upload", { token: uploadToken, body: tinyWebm, headers: { "content-type": "video/webm" } });
ok(r.status === 401 && r.data.error.code === "WRONG_TOKEN", "upload token can't do single uploads");
const big = Buffer.alloc(partSize + 123_456);
for (let i = 0; i < big.length; i += 4096) big[i] = (i / 4096) & 0xff;
const parts = [];
for (let n = 1, off = 0; off < big.length; n++, off += partSize) {
  r = await call("PUT", `/api/upload/multipart/${n}`, { token: uploadToken, body: big.subarray(off, off + partSize) });
  ok(r.status === 200 && r.data.etag, `part ${n} uploaded`, r.status);
  parts.push(r.data);
}
r = await call("PUT", "/api/upload/multipart/0", { token: uploadToken, body: tinyWebm });
ok(r.status === 400, "part 0 rejected");
r = await call("POST", "/api/upload/multipart/complete", { token: uploadToken, json: { parts: [...parts].reverse() } });
ok(r.status === 201 && r.data.size === big.length, "multipart complete -> link", JSON.stringify(r.data).slice(0, 90));
const multi = r.data;
res = await fetch(multi.url);
buf = Buffer.from(await res.arrayBuffer());
ok(res.status === 200 && buf.equals(big), "multipart object round-trips byte-for-byte", buf.length);

// --- Link recovery
r = await call("GET", "/api/links/list", { token: session });
ok(r.status === 200 && r.data.items.length === 3, "session can list own links", r.data.items?.length);
ok(r.data.items.some((i) => i.id === shot.id && i.url.endsWith(".png")), "the screenshot is listed with the recordings");
r = await call("POST", "/api/auth/magic-link", { json: { email, purpose: "links" } });
ok(r.status === 202, "links email accepted (2nd email this window)");
const linksLink = await linkFromLog("links");
ok(linksLink.startsWith("http://localhost:5173/view-my-links?token="), "recovery link points at /view-my-links");
const linksToken = new URL(linksLink).searchParams.get("token");
r = await call("GET", "/api/links/list", { token: linksToken });
const items = r.data.items ?? [];
ok(r.status === 200 && items.length === 3 && items.every((i) => i.remainingSeconds > 7 * 86400 - 120), "recovery token lists 3 links with ~7d left");
ok(items[0].id === multi.id, "newest first");
r = await call("GET", "/api/links/list", { token: linksToken });
ok(r.status === 200, "recovery token reusable for page reloads");
r = await call("POST", "/api/upload", { token: linksToken, body: tinyWebm, headers: { "content-type": "video/webm" } });
ok(r.status === 401, "recovery token can't upload");

// Another user's view is empty.
r = await call("POST", "/api/auth/magic-link", { json: { email: `other-${randomUUID().slice(0, 6)}@example.com`, purpose: "login" } });
ok(r.status === 202, "other user email accepted");

// --- Rate limit: 3 per email per 15 min (2 used)
r = await call("POST", "/api/auth/magic-link", { json: { email } });
ok(r.status === 202, "3rd email allowed");
r = await call("POST", "/api/auth/magic-link", { json: { email: email.toUpperCase() } });
ok(r.status === 429 && Number(r.headers.get("retry-after")) > 800, "4th email -> 429 (case-insensitive)", r.headers.get("retry-after"));

// --- Cancellation
r = await webhook(subscriptionEvent("deleted", { email, at: T + 90 }));
ok(r.status === 200 && r.data.applied, "cancel webhook applied");
r = await call("POST", "/api/upload", { token: session, body: tinyWebm, headers: { "content-type": "video/webm" } });
ok(r.status === 402, "upload refused after cancel even with paid=true token", r.status);

r = await webhook(invoicePaid({ email, at: T + 100 }));
ok(r.data.applied === false && !(await paid()), "a canceled subscription can't come back");
await webhook(subscriptionEvent("created", { email, id: "sub_again", at: T + 110 }));
ok(await paid(), "subscribing again starts a new one");
r = await webhook(subscriptionEvent("deleted", { email, at: T + 120 }));
ok(r.data.applied === false && (await paid()), "the old subscription's events can't end the new one");

// --- Pay-per-day: for a signed-in address, and only once a subscription has ended
await webhook(subscriptionEvent("deleted", { email, id: "sub_again", at: T + 130 }));
ok(!(await paid()), "no subscription left before buying days");
r = await call("POST", "/api/checkout/days", { json: { days: 5 } });
ok(r.status === 401 && r.data.error.code === "MISSING_TOKEN", "days need a session: nobody pays for days they can't use");
r = await call("POST", "/api/checkout/days", { token: "not-a-token", json: { days: 5 } });
ok(r.status === 401 && r.data.error.code === "INVALID_TOKEN", "a bad session is refused");
r = await call("POST", "/api/checkout/days", { token: session, json: { days: 5 } });
const forCapann = bachs.requests.at(-1).body;
ok(r.status === 200 && r.data.url === CHECKOUT_URL && forCapann.customer?.email === normalized
  && forCapann.metadata?.capann_email === normalized
  && forCapann.product_cart[0].product_id === ONE_TIME_PRODUCT_ID && forCapann.product_cart[0].pricing.amount === "2.50",
  "days are for the signed-in address");
for (const bad of [1, 31, 5.5, "7", undefined]) {
  r = await call("POST", "/api/checkout/days", { token: session, json: { days: bad } });
  ok(r.status === 400 && r.data.error.code === "INVALID_DAYS", `${JSON.stringify(bad)} days refused`, r.data.error?.message);
}
for (const [count, amount] of [[2, "1.00"], [7, "3.50"], [30, "15.00"]]) {
  r = await call("POST", "/api/checkout/days", { token: session, json: { days: count } });
  const order = bachs.requests.at(-1).body;
  ok(r.status === 200 && r.data.url === CHECKOUT_URL && order.product_cart[0].product_id === ONE_TIME_PRODUCT_ID
    && order.product_cart[0].pricing.price_type === "fixed" && order.product_cart[0].pricing.amount === amount
    && order.billing_currency === "USD" && order.customer_bears_fee === false && order.customer?.email === normalized,
    `${count} days cost $${amount}`);
}
// The days Bachs is told are the days its webhook brings back.
const { metadata } = bachs.requests.at(-1).body;
const DAY = 86400000;
const five = { ...metadata, capann_days: "5" };
const pass = (id, daysAgo, extra) => checkoutCompleted({ email, id, metadata: five, at: Date.now() - daysAgo * DAY, ...extra });
const checkoutPaid = async (id) => (await call("GET", `/api/checkout/status?checkout_id=${id}`)).data.paid;
ok((await checkoutPaid("chk_first")) === false, "a checkout not paid yet isn't reported paid");
ok((await checkoutPaid("")) === false && (await checkoutPaid("../sub")) === false, "a checkout id that can't be one isn't paid");
r = await webhook(pass("chk_free", 0, { status: "no_payment_required" }));
ok((await checkoutPaid("chk_free")) === false, "a checkout that took no payment isn't reported paid");
ok(r.data.applied === false && !(await paid()), "a checkout that took no payment gives no days");
r = await webhook(pass("chk_other", 0, { metadata: {} }));
ok(r.data.applied === false && !(await paid()), "a checkout for something else gives no days");
ok((await checkoutPaid("chk_other")) === true, "a paid checkout without days (the subscription's) is reported paid");
r = await webhook(pass("chk_unreadable", 0, { email: "", metadata: { capann_days: "5" } }));
ok(r.status === 500, "days without a readable buyer fail, so Bachs retries them");
r = await webhook(pass("chk_first", 5.1));
ok(r.data.applied && !(await paid()), "5 days bought 5.1 days ago are over, with no grace period");
ok((await checkoutPaid("chk_first")) === true, "a paid checkout for days is reported paid");
// Counted from the purchase these would be over too; they start when the first ones end.
// Whatever address was typed at checkout, they go to the one it was made for.
const second = pass("chk_second", 5.05, { email: "someone-else@example.com" });
r = await webhook(second);
ok(r.data.applied && (await paid()), "days bought early are added after the first ones");
r = await call("POST", "/api/checkout", { token: session });
ok(r.status === 200 && r.data.url === CHECKOUT_URL, "days left don't block subscribing");
r = await webhook(second);
ok(r.status === 200 && r.data.applied === false, "the same payment twice adds days once");
r = await call("POST", "/api/upload", { token: session, body: tinyWebm, headers: { "content-type": "video/webm" } });
ok(r.status === 201, "days bought once include links", r.status);
let limited;
for (let i = 0; i < 10 && limited?.status !== 429; i++) limited = await call("POST", "/api/checkout/days", { token: session, json: { days: 5 } });
ok(limited.status === 429 && Number(limited.headers.get("retry-after")) > 0, "day checkouts are limited per address");

// --- What the session says is paid for, and Cancel in Capann's Settings
const current = async () => (await call("GET", "/api/auth/session", { token: session })).data;
let now = await current();
ok(now.paid && now.plan?.kind === "days" && Date.parse(now.plan.endsAt) > Date.now(), "the session says days are paid for", JSON.stringify(now.plan));

const TP = Date.now();
await webhook(subscriptionEvent("created", { email, id: "sub_plan", at: TP }));
now = await current();
ok(now.plan?.kind === "monthly" && now.plan.renews === true, "the subscription comes first in the plan", JSON.stringify(now.plan));
r = await call("POST", "/api/checkout/days", { token: session, json: { days: 5 } });
ok(r.status === 409 && r.data.error.code === "ALREADY_PAID", "no checkout for days during a subscription", r.data.error?.message);

// Cancel: the subscription at the end of the month, the days now.
bachs.failNext = true;
r = await call("POST", "/api/plan/cancel", { token: session });
ok(r.status === 502 && r.data.error.code === "CANCEL_FAILED" && (await current()).plan?.renews === true,
  "Bachs failing leaves Premium as it was", r.status);
r = await call("POST", "/api/plan/cancel", { token: session });
const cancelled = bachs.requests.at(-1);
ok(r.status === 200 && r.data.paid && r.data.plan?.kind === "monthly" && r.data.plan.renews === false
  && r.data.plan.endsAt === now.plan.endsAt, "cancel keeps the month paid for", JSON.stringify(r.data));
ok(cancelled.path === "DELETE /v1/subscriptions/sub_plan" && cancelled.body.cancel_at_period_end === true,
  "Bachs is asked to cancel at the period's end", JSON.stringify(cancelled));
ok((await current()).plan?.renews === false, "the session says it won't renew");
r = await call("POST", "/api/checkout/days", { token: session, json: { days: 5 } });
ok(r.status === 409, "days still wait for the cancelled subscription to end");
r = await call("POST", "/api/plan/cancel", { token: session });
ok(r.status === 409 && r.data.error.code === "NOTHING_TO_CANCEL", "nothing left to cancel");
r = await call("POST", "/api/plan/cancel");
ok(r.status === 401, "cancel needs a session");

await webhook(subscriptionEvent("updated", { email, id: "sub_plan", at: TP + 10, cancelling: true }));
ok((await current()).plan?.renews === false, "Bachs' own event agrees");
await webhook(subscriptionEvent("updated", { email, id: "sub_plan", at: TP + 20 }));
ok((await current()).plan?.renews === true, "undone in Bachs' portal, it renews again");
await webhook(invoicePaid({ email, id: "sub_plan", at: TP + 30 }));
ok((await current()).plan?.renews === true, "an invoice doesn't change that");
await webhook(subscriptionEvent("deleted", { email, id: "sub_plan", at: TP + 40 }));
now = await current();
ok(!now.paid && now.plan === null, "when it ends, so does Premium: cancelled days don't come back", JSON.stringify(now.plan));

// Days only: they end at once, and Bachs isn't asked.
await webhook(pass("chk_last", 0));
ok((await current()).plan?.kind === "days", "days bought again");
const asked = bachs.requests.length;
r = await call("POST", "/api/plan/cancel", { token: session });
ok(r.status === 200 && r.data.paid === false && r.data.plan === null && bachs.requests.length === asked,
  "cancelling days ends them now", JSON.stringify(r.data));
r = await call("POST", "/api/upload", { token: session, body: tinyWebm, headers: { "content-type": "video/webm" } });
ok(r.status === 402, "no links after cancelling days", r.status);

// --- CORS
res = await fetch(`${BASE}/api/links/list`, { method: "OPTIONS", headers: { origin: "http://localhost:5173", "access-control-request-method": "GET" } });
ok(res.status === 204 && res.headers.get("access-control-allow-origin") === "http://localhost:5173", "CORS preflight for site origin");
res = await fetch(`${BASE}/api/links/list`, { method: "OPTIONS", headers: { origin: "https://evil.example" } });
ok(!res.headers.get("access-control-allow-origin"), "no CORS for unknown origin");

bachs.close();
console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
