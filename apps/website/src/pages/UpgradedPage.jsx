import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Notice } from '../components/ui/Feedback.jsx'
import { dayPurchaseStatus } from '../premium/checkout.js'
import { findExtension, refreshExtension } from '../premium/extension.js'
import { usePrivatePage } from '../premium/usePrivatePage.js'
import { DoneMark, Lead, Notices, PageTitle, PremiumPage, RetryButton, StatusLine } from '../premium/PremiumLayout.jsx'

// /upgraded — the Bachs post-checkout redirect. Asks the extension to re-check
// `paid` with the server. The payment webhook can land a few seconds after the
// visitor does, so it retries briefly before offering a manual re-check. The
// extension also re-checks when the visitor returns to its tab, so this page is
// a nicety, not a requirement.
//
// Bachs adds `?checkout_id=`. Days bought by an address that already subscribes
// (without Capann signed in, which would have refused them) are refunded when
// the payment arrives; the page asks the API about that purchase and, if so,
// says so instead.

const ATTEMPTS = 4
const RETRY_DELAY_MS = 3000
const REFRESH_TIMEOUT_MS = 20_000
const PURCHASE_ATTEMPTS = 6
const PURCHASE_DELAY_MS = 2500

const SUMMARY = {
  checking: 'Checking your upgrade with Capann…',
  paid: 'Premium is active. You can close this tab.',
  pending: 'Capann hasn’t seen your payment yet.',
  'signed-out': 'Capann isn’t signed in in this browser.',
  'no-extension': 'Couldn’t reach Capann Premium from this page.',
  error: '',
}

/** True once the API says this checkout's days were refunded. */
function useRefundedPurchase(checkoutId) {
  const [refunded, setRefunded] = useState(false)

  useEffect(() => {
    if (!checkoutId) return
    const controller = new AbortController()
    let timer = 0

    async function check() {
      for (let attempt = 1; attempt <= PURCHASE_ATTEMPTS; attempt++) {
        let status
        try {
          status = await dayPurchaseStatus(checkoutId, controller.signal)
        } catch (error) {
          // Leaving, or the API can't say: the usual check carries on.
          if (!controller.signal.aborted) console.warn('[capann] checking the purchase failed', error)
          return
        }
        if (status === 'refunded') {
          setRefunded(true)
          return
        }
        // Added, or never heard of (a monthly checkout): nothing to say here.
        if (status === 'added' || attempt === PURCHASE_ATTEMPTS) return
        await new Promise((resolve) => {
          timer = setTimeout(resolve, PURCHASE_DELAY_MS)
        })
        if (controller.signal.aborted) return
      }
    }

    check()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [checkoutId])

  return refunded
}

export default function UpgradedPage() {
  usePrivatePage('Upgrade · Capann')

  const [searchParams] = useSearchParams()
  const refunded = useRefundedPurchase(searchParams.get('checkout_id'))
  const [state, setState] = useState({ status: 'checking' })
  const [run, setRun] = useState(0)

  useEffect(() => {
    let active = true
    let timer = 0
    const wait = (ms) =>
      new Promise((resolve) => {
        timer = setTimeout(resolve, ms)
      })

    async function check() {
      const found = await findExtension()
      if (!active) return
      if (found.status !== 'premium') {
        setState({ status: 'no-extension' })
        return
      }

      for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
        let reply
        try {
          reply = await refreshExtension(found.id, REFRESH_TIMEOUT_MS)
        } catch {
          // No reply (removed, disabled, or timed out).
          if (active) setState({ status: 'no-extension' })
          return
        }
        if (!active) return
        if (!reply?.ok) {
          setState({ status: 'error', message: reply?.error })
          return
        }
        if (reply.paid) {
          setState({ status: 'paid' })
          return
        }
        if (!reply.signedIn) {
          setState({ status: 'signed-out' })
          return
        }
        if (attempt < ATTEMPTS) {
          await wait(RETRY_DELAY_MS)
          if (!active) return
        }
      }
      setState({ status: 'pending' })
    }

    check()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [run])

  function checkAgain() {
    setState({ status: 'checking' })
    setRun((value) => value + 1)
  }

  // The refund decides the page: what Capann says about Premium doesn't matter here.
  const status = refunded ? 'refunded' : state.status
  const paid = status === 'paid'
  const checkAgainButton = <RetryButton small onClick={checkAgain} />

  return (
    <PremiumPage>
      {paid && <DoneMark />}
      <PageTitle>
        {refunded ? 'You already have Premium' : paid ? 'Premium is active' : 'Finishing your upgrade'}
      </PageTitle>
      <Lead>
        {refunded
          ? 'This email already has a Premium subscription, so we refunded your payment for days. The refund can take a few days to reach you.'
          : paid
            ? 'Stopping a recording now gives you a link. You can close this tab.'
            : 'Thanks for upgrading. Capann is confirming your payment so recordings can be shared as links.'}
      </Lead>

      {/* Not a success, so no mint dot: announced only. */}
      <StatusLine busy quiet={status !== 'checking'}>
        {refunded ? 'Your payment for days was refunded.' : SUMMARY[status]}
      </StatusLine>

      {refunded && (
        <Notices>
          <Notice title="Want to pay per day instead?">
            Cancel the subscription in Capann’s Settings, then buy days once it ends.
          </Notice>
        </Notices>
      )}

      {status === 'pending' && (
        <Notices>
          <Notice title="Your payment hasn’t reached Capann yet" actions={checkAgainButton}>
            It usually arrives within a minute. Capann also checks again when you go back to the tab where you started.
          </Notice>
        </Notices>
      )}

      {status === 'signed-out' && (
        <Notices>
          <Notice title="Capann isn’t signed in in this browser" actions={checkAgainButton}>
            Sign in from Capann’s Record view with the email you used at checkout, and Premium will be there.
          </Notice>
        </Notices>
      )}

      {status === 'no-extension' && (
        <Notices>
          <Notice title="Couldn’t reach Capann Premium from this page" actions={checkAgainButton}>
            If you paid on the website, open Capann and sign in from its Record view with the email you used at checkout. If
            you started in Capann, go back to that tab and it checks again.
          </Notice>
        </Notices>
      )}

      {status === 'error' && (
        <Notices>
          <Notice tone="error" role="alert" title="Couldn’t check your upgrade" actions={checkAgainButton}>
            {state.message || 'Capann didn’t answer as expected. Try again in a moment.'}
          </Notice>
        </Notices>
      )}
    </PremiumPage>
  )
}
