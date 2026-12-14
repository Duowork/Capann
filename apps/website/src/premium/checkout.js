import { requestCheckoutLink } from '@capann/api-client'
import { API_URL } from './config.js'
import { checkoutFromExtension, findExtension } from './extension.js'

// The monthly subscription from the website. Bachs needs the buyer's email to
// start a subscription, and checkout needs a session for that address (so the
// answer can say it already pays). The website has no sign-in, so the session
// is Capann's when it is signed in in this browser; otherwise the visitor gets
// a checkout link by email (`/verify?token=…&next=checkout`), and /verify opens
// checkout with the session it exchanges.

/** Capann asks the API, which asks Bachs: give it more than a ping. */
const CHECKOUT_TIMEOUT_MS = 20000

/**
 * The monthly checkout through Capann, for the address it is signed in with.
 *
 * Resolves with one of:
 * - `{ status: 'checkout', url }` — Bachs' checkout for that address.
 * - `{ status: 'already-paid' }` — it already has a subscription: nothing to buy.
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
