import { startMonthlyCheckout } from '@capann/api-client'
import { API_URL } from './config.js'
import { checkoutFromExtension, findExtension } from './extension.js'

// The monthly subscription from the website. Bachs needs the buyer's email to
// start a subscription, and the website has no sign-in, so the address comes
// from Capann when it is signed in in this browser, or else from the visitor.

/** Capann asks the API, which asks Bachs: give it more than a ping. */
const CHECKOUT_TIMEOUT_MS = 20000

/**
 * The monthly checkout through Capann, for the address it is signed in with.
 *
 * Resolves with one of:
 * - `{ status: 'checkout', url }` — Bachs' checkout for that address.
 * - `{ status: 'already-paid' }` — Premium is already active there: nothing to buy.
 * - `{ status: 'needs-email' }` — no Premium build signed in here, an older one
 *   that doesn't know the request, or it couldn't make one: ask the visitor.
 *
 * @returns {Promise<
 *   | { status: 'checkout', url: string }
 *   | { status: 'already-paid' }
 *   | { status: 'needs-email' }
 * >}
 */
export async function monthlyCheckoutThroughCapann() {
  const extension = await findExtension()
  if (extension.status !== 'premium') return { status: 'needs-email' }
  try {
    const reply = await checkoutFromExtension(extension.id, CHECKOUT_TIMEOUT_MS)
    if (reply.ok && reply.status === 'checkout') return { status: 'checkout', url: reply.url }
    if (reply.ok && reply.status === 'already-paid') return { status: 'already-paid' }
  } catch (error) {
    // Capann didn't answer in time. The visitor's own address still works.
    console.warn('[capann] checkout through the extension failed', error)
  }
  return { status: 'needs-email' }
}

/**
 * The monthly checkout for an address the visitor typed. Premium goes to it,
 * and using it means signing in to Capann with it.
 *
 * @param {string} email
 * @param {AbortSignal} [signal]
 * @returns {Promise<string>} Bachs' checkout URL
 */
export async function monthlyCheckoutForEmail(email, signal) {
  const { url } = await startMonthlyCheckout(API_URL, email, { signal })
  return url
}
