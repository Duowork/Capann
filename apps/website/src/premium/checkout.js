import { getDayCheckoutStatus, requestCheckoutLink, startDayCheckout } from '@capann/api-client'
import { API_URL } from './config.js'
import { checkoutFromExtension, dayCheckoutFromExtension, findExtension } from './extension.js'

// Checkout from the website, which has no sign-in. When Capann is signed in in
// this browser, it makes the checkout with its session: Premium goes to the
// address it has proven, and the answer can say that address already pays.
//
// Without it, the monthly subscription needs an email first (Bachs needs one to
// start a subscription, and checkout a session for it): the visitor gets a
// checkout link by email (`/verify?token=…&next=checkout`), and /verify opens
// checkout with the session it exchanges. Days open Bachs' checkout straight
// away, and it asks for the email that gets them.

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
 * Pay-per-day. Through Capann when it is signed in here, so the days go to its
 * address; otherwise Bachs' checkout asks for the email. Rejects with an
 * ApiError when checkout didn't open.
 *
 * Resolves with one of:
 * - `{ status: 'checkout', url }` — Bachs' checkout.
 * - `{ status: 'already-paid' }` — Capann's address has a subscription: days
 *   can only be bought once it has ended.
 *
 * @param {number} days
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ status: 'checkout', url: string } | { status: 'already-paid' }>}
 */
export async function dayCheckout(days, signal) {
  const outcome = await checkoutThroughCapann((id) => dayCheckoutFromExtension(id, days, CHECKOUT_TIMEOUT_MS))
  if (outcome) return outcome
  const { url } = await startDayCheckout(API_URL, days, { signal })
  return { status: 'checkout', url }
}

/**
 * What became of a Pay-per-day purchase, for `/upgraded?checkout_id=…` (Bachs
 * adds the id): `pending` until its payment arrives (a monthly checkout stays
 * pending), then `added`, or `refunded` when the address already subscribes.
 *
 * @param {string} checkoutId
 * @param {AbortSignal} [signal]
 * @returns {Promise<'pending' | 'added' | 'refunded'>}
 */
export async function dayPurchaseStatus(checkoutId, signal) {
  return (await getDayCheckoutStatus(API_URL, checkoutId, { signal })).status
}

/**
 * Emails the visitor a checkout link: a sign-in link that goes on to checkout.
 * The API answers the same whatever the address.
 *
 * @param {string} email
 * @param {AbortSignal} [signal]
 * @returns {Promise<void>}
 */
export async function emailCheckoutLink(email, signal) {
  await requestCheckoutLink(API_URL, email, { signal })
}
