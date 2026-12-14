// A stand-in for Bachs in the end-to-end tests (this API's and the
// extension's): it answers the Worker's checkout, cancel, and refund requests
// and sends webhooks signed the way Bachs documents. The values match
// .dev.vars.example.
import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";

export const PRODUCT_ID = "prod_local_premium";
export const ONE_TIME_PRODUCT_ID = "prod_local_days";
export const CHECKOUT_URL = "https://checkout.bachs.example/c/test";
const API_KEY = "sk_sandbox_local";
export const WEBHOOK_SECRET = "local-dev-webhook-secret";
const PORT = 8798;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Starts the API. `requests` collects what the Worker sent; set `failNext` to
 * make the next request fail, `refuseRefund` to refuse the next refund.
 */
export async function startFakeBachs() {
  const fake = { requests: [], failNext: false, refuseRefund: false, close: () => server.close() };
  const server = createServer(async (request, response) => {
    let text = "";
    for await (const chunk of request) text += chunk;
    const path = `${request.method} ${request.url}`;
    const body = text ? JSON.parse(text) : null;
    fake.requests.push({ path, authorization: request.headers.authorization, body });
    const answer = (status, json) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(json));
    };
    const failed = fake.failNext || request.headers.authorization !== `Bearer ${API_KEY}`;
    fake.failNext = false;
    if (failed) return answer(401, { detail: "Invalid API key", error_code: "UNAUTHORIZED" });
    if (path.startsWith("DELETE /v1/subscriptions/"))
      return answer(200, {
        subscription_id: decodeURIComponent(path.slice("DELETE /v1/subscriptions/".length)),
        status: "active",
        cancel_at_period_end: body?.cancel_at_period_end === true,
      });
    if (path === "POST /v1/refunds") {
      const refused = fake.refuseRefund;
      fake.refuseRefund = false;
      return refused
        ? answer(400, { detail: "Not enough balance for this refund", error_code: "INSUFFICIENT_BALANCE" })
        : answer(201, { refund_id: "rf_test", charge_id: body.charge_id, reference: body.reference, status: "processing" });
    }
    return answer(201, { checkout_id: "chk_test", checkout_url: CHECKOUT_URL, status: "open" });
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(PORT, "127.0.0.1", resolve);
  });
  return fake;
}

const envelope = (type, at, data) => ({
  id: `evt_${randomUUID()}`,
  type,
  // Bachs sends microseconds and an offset.
  created_at: new Date(at).toISOString().replace("Z", "456+00:00"),
  organization_id: "acct_test",
  data,
});

/** `customer.subscription.<change>`. `at` is when it happened, in milliseconds. */
export function subscriptionEvent(
  change,
  { email, id = "sub_test", status = "active", product = PRODUCT_ID, at = Date.now(), days = 30, cancelling = false },
) {
  return envelope(`customer.subscription.${change}`, at, {
    subscription_id: id,
    customer: { customer_id: "cust_test", email },
    product_id: product,
    status,
    current_period_end: new Date(Date.now() + days * DAY_MS).toISOString(),
    cancel_at_period_end: cancelling,
    metadata: {},
  });
}

/** `invoice.paid`. `id: null` is a one-off invoice, without a subscription. */
export function invoicePaid({ email, id = "sub_test", at = Date.now(), days = 30 }) {
  return envelope("invoice.paid", at, {
    invoice_id: "inv_test",
    subscription: id && { subscription_id: id },
    customer: { customer_id: "cust_test", email },
    status: "paid",
    period_end: new Date(Date.now() + days * DAY_MS).toISOString(),
  });
}

/**
 * `checkout.completed` for a one-time payment by someone who typed their email
 * at checkout: Bachs has no customer for them, only `customer_details`.
 * The charge is `ch_<checkout id>`.
 */
export function checkoutCompleted({ email, id, metadata = {}, status = "paid", at = Date.now() }) {
  return envelope("checkout.completed", at, {
    checkout_id: id,
    status: "completed",
    mode: "payment",
    payment_status: status,
    customer: null,
    customer_details: { email, name: "Tester" },
    subscription: null,
    metadata,
    charge: status === "paid" ? { id: `ch_${id}`, amount: "2.50", currency: "USD", status: "succeeded" } : null,
  });
}

/** `refund.failed` for the refund the Worker made for a checkout, or for any `reference`. */
export function refundFailed({ checkoutId, reference = `capann-days-${checkoutId}`, at = Date.now() }) {
  return envelope("refund.failed", at, {
    refund_id: "rf_test",
    charge_id: `ch_${checkoutId}`,
    reference,
    status: "failed",
    requested_amount: "2.50",
    refunded_amount: null,
    refund_fee_amount: "0.00",
    fee_bearer: "org",
    reason: "Days bought during a Premium subscription",
  });
}

const sign = (raw, timestamp, secret) =>
  createHmac("sha256", secret).update(`${timestamp}.${raw}`).digest("hex");

/**
 * Delivers an event as Bachs does. `secrets` are the currently valid signing
 * secrets (two while one is rotated), `age` how many seconds ago it was signed.
 */
export function deliver(apiUrl, event, { secrets = [WEBHOOK_SECRET], age = 0, tamper = false } = {}) {
  const raw = JSON.stringify(event);
  const timestamp = Math.floor(Date.now() / 1000) - age;
  const signatures = secrets.map((secret) => sign(raw, timestamp, secret));
  return fetch(`${apiUrl}/api/webhooks/bachs`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-bachs-timestamp": String(timestamp),
      "x-bachs-signature": signatures[0],
      "x-bachs-signature-v2": [`t=${timestamp}`, ...signatures.map((s) => `v1=${s}`)].join(","),
    },
    body: tamper ? raw.replace("@", "@x") : raw,
  });
}
