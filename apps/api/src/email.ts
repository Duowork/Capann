import { PAY_PER_DAY, PREMIUM_MONTHLY_USD } from "@capann/contract";
import type { MagicLinkNext, MagicLinkPurpose } from "@capann/contract";
import type { Env } from "./env";
import { HttpError } from "./http";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Users are identified only by email, so one person must always map to one
 * string: trimmed and lowercased. Returns null for anything that isn't an
 * address.
 */
export function normalizeEmail(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const email = input.trim().toLowerCase();
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) return null;
  return email;
}



/** What an email is for: a link's purpose, or a sign-in link that goes on to checkout. */
type EmailKind = MagicLinkPurpose | MagicLinkNext;

const COPY: Record<EmailKind, { subject: string; heading: string; action: string; note: string }> = {
  login: {
    subject: "Your Capann sign-in link",
    heading: "Sign in to Capann",
    action: "Sign in",
    note: "This link signs you in on this browser and works once, for 15 minutes.",
  },
  links: {
    subject: "Your Capann recording links",
    heading: "View your Capann links",
    action: "View my links",
    note: "This link shows your recordings from the last 7 days and expires in 15 minutes.",
  },
  checkout: {
    subject: "Your Capann Premium checkout link",
    heading: "Continue to checkout",
    action: "Continue to checkout",
    note: `This link opens checkout for Capann Premium, $${PREMIUM_MONTHLY_USD} a month, and works once, for 15 minutes.`,
  },
};

/** A checkout link for Pay-per-day says how many days it pays for. */
function dayCopy(days: number): (typeof COPY)[EmailKind] {
  const total = (days * PAY_PER_DAY.usd).toFixed(2);
  return {
    ...COPY.checkout,
    subject: "Your Capann Pay-per-day checkout link",
    note: `This link opens checkout for ${days} days of Capann Premium, $${total}, and works once, for 15 minutes.`,
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

interface Email {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/** Resend's answers when the plan's daily or monthly quota is used up. */
const QUOTA_ERRORS = new Set(["daily_quota_exceeded", "monthly_quota_exceeded"]);

const SEND_FAILED = (): HttpError =>
  new HttpError(502, "EMAIL_FAILED", "We couldn't send the email. Try again shortly.");

/** "Capann <login@example.com>" or a bare address, as Cloudflare's binding takes it. */
function sender(from: string): string | EmailAddress {
  const match = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from);
  return match?.[1] ? { name: match[1], email: match[2]! } : (match?.[2] ?? from.trim());
}

async function sendWithCloudflare(env: Env, binding: SendEmail, email: Email): Promise<void> {
  try {
    await binding.send({
      from: sender(env.EMAIL_FALLBACK_FROM || env.EMAIL_FROM),
      to: email.to,
      subject: email.subject,
      html: email.html,
      text: email.text,
    });
  } catch (error) {
    const code = (error as { code?: unknown }).code;
    console.error(`[capann] fallback email send failed: ${String(code ?? error)}`);
    throw SEND_FAILED();
  }
}

/**
 * Resend sends. When its quota is used up (100 a day and 3,000 a month on the
 * free plan) and Cloudflare Email Sending is bound, the email goes through
 * Cloudflare instead, so sign-in keeps working until the quota resets.
 */
async function sendEmail(env: Env, email: Email): Promise<void> {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.RESEND_API_KEY}`,
      "content-type": "application/json",
      // Resend refuses requests without one.
      "user-agent": "capann-api",
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [email.to],
      subject: email.subject,
      html: email.html,
      text: email.text,
    }),
  });
  if (response.ok) return;

  const body = await response.text();
  let name: unknown;
  try {
    name = (JSON.parse(body) as { name?: unknown }).name;
  } catch {
    // Not JSON: not a quota answer.
  }
  if (response.status === 429 && typeof name === "string" && QUOTA_ERRORS.has(name) && env.EMAIL) {
    console.warn(`[capann] Resend ${name}; sending through Cloudflare Email Sending`);
    await sendWithCloudflare(env, env.EMAIL, email);
    return;
  }
  console.error(`[capann] email send failed: ${response.status} ${body}`);
  throw SEND_FAILED();
}

export async function sendMagicLink(
  env: Env,
  to: string,
  kind: EmailKind,
  link: string,
  /** A checkout link for Pay-per-day. */
  days?: number,
): Promise<void> {
  const copy = kind === "checkout" && days ? dayCopy(days) : COPY[kind];

  if (env.EMAIL_TRANSPORT === "console") {
    // Local development only: wrangler.jsonc defaults to "resend".
    console.log(`[capann] ${kind} link for ${to}: ${link}`);
    return;
  }

  const safeLink = escapeHtml(link);
  const html = `<!doctype html>
<html><body style="margin:0;padding:32px 16px;background:#f5f5f7;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#1c1c20">
  <div style="max-width:440px;margin:0 auto;background:#fff;border-radius:16px;padding:32px">
    <h1 style="margin:0 0 16px;font-size:20px">${copy.heading}</h1>
    <p style="margin:0 0 24px;font-size:14px;line-height:1.5;color:#55555c">${copy.note}</p>
    <a href="${safeLink}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:#1c1c20;color:#fff;text-decoration:none;font-weight:600;font-size:14px">${copy.action}</a>
    <p style="margin:24px 0 0;font-size:12px;line-height:1.5;color:#8b8b93">If you didn't ask for this, you can ignore this email.</p>
  </div>
</body></html>`;
  const text = `${copy.heading}\n\n${copy.note}\n\n${link}\n\nIf you didn't ask for this, you can ignore this email.`;

  await sendEmail(env, { to, subject: copy.subject, html, text });
}
