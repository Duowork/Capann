import { requestCheckoutLink } from '@capann/api-client'
import { API_URL } from './config.js'
import { checkoutFromExtension, dayCheckoutFromExtension, findExtension } from './extension.js'

// Checkout from the website, which has no sign-in. Checkout is always for an
// address someone has proven, so an address that already subscribes is told so
// before it pays anything. When Capann is signed in in this browser, it makes
// the checkout with its session. Without it, the visitor gets a checkout link
// by email (`/verify?token=…&next=checkout`, plus `&days=N` for Pay-per-day),
// and /verify opens checkout with the session it exchanges.

/** Capann asks the API, which asks Bachs: give it more than a ping. */
const CHECKOUT_TIMEOUT_MS = 20000

/** @typedef {import('@capann/contract').CheckoutReply} CheckoutReply */

/**
 * A checkout through Capann, for the address it is signed in with, or null
 * when there is none: no Premium build signed in here, an older one that
 * doesn't know the request, or it couldn't make one.
 *
 * @param {(id: string) => Promise<CheckoutReply>} ask
 * @returns {Promise<{ status: 'checkout', url: string } | { status: 'already-paid' } | null>}
 */
async function checkoutThroughCapann(ask) {
  const extension = await findExtension()
  if (extension.status !== 'premium') return null
  try {
    const reply = await ask(extension.id)
    if (reply.ok && reply.status === 'checkout') return { status: 'checkout', url: reply.url }
    if (reply.ok && reply.status === 'already-paid') return { status: 'already-paid' }
  } catch (error) {
    // Capann didn't answer in time. Checking out without it still works.
    console.warn('[capann] checkout through the extension failed', error)
  }
  return null
}

/**
 * The monthly checkout through Capann, for the address it is signed in with.
 *
 * Resolves with one of:
 * - `{ status: 'checkout', url }` — Bachs' checkout for that address.
 * - `{ status: 'already-paid' }` — it already has a subscription: nothing to buy.
 * - `{ status: 'needs-email' }` — Capann can't make one here: ask the visitor.
 *
 * @returns {Promise<
 *   | { status: 'checkout', url: string }
 *   | { status: 'already-paid' }
 *   | { status: 'needs-email' }
 * >}
 */
export async function monthlyCheckoutThroughCapann() {
  const outcome = await checkoutThroughCapann((id) => checkoutFromExtension(id, CHECKOUT_TIMEOUT_MS))
  return outcome ?? { status: 'needs-email' }
}

/**
 * Pay-per-day through Capann, for the address it is signed in with. Resolves
 * like `monthlyCheckoutThroughCapann`; `already-paid` means that address has a
 * subscription, so days can only be bought once it has ended.
 *
 * @param {number} days
 * @returns {Promise<
 *   | { status: 'checkout', url: string }
 *   | { status: 'already-paid' }
 *   | { status: 'needs-email' }
 * >}
 */
export async function dayCheckoutThroughCapann(days) {
  const outcome = await checkoutThroughCapann((id) => dayCheckoutFromExtension(id, days, CHECKOUT_TIMEOUT_MS))
  return outcome ?? { status: 'needs-email' }
}

/**
 * Emails the visitor a checkout link: a sign-in link that goes on to checkout,
 * for the monthly subscription, or for `days` of Pay-per-day. The API answers
 * the same whatever the address.
 *
 * @param {string} email
 * @param {{ days?: number, signal?: AbortSignal }} [options]
 * @returns {Promise<void>}
 */
export async function emailCheckoutLink(email, { days, signal } = {}) {
  await requestCheckoutLink(API_URL, email, { days, signal })
}
