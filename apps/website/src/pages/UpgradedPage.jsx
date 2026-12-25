import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { checkoutStatus } from '@capann/api-client'
import { Notice } from '../components/ui/Feedback.jsx'
import { API_URL } from '../premium/config.js'
import { findExtension, refreshExtension } from '../premium/extension.js'
import { usePrivatePage } from '../premium/usePrivatePage.js'
import {
  Actions,
  DoneMark,
  InstallButton,
  Lead,
  Notices,
  PageTitle,
  PremiumPage,
  RetryButton,
  StatusLine,
} from '../premium/PremiumLayout.jsx'

// /upgraded?checkout_id=… — where Bachs sends people after paying. Two things
// are checked, separately: whether the payment arrived (the API, which works in
// any browser), and whether Capann here has Premium (the extension, when it
// answers). So someone who paid where Capann Premium isn't installed still
// learns the payment went through, and what to do next. The webhook can land
// after the visitor does, so both retry before offering "Check again".

const ATTEMPTS = 4
const RETRY_DELAY_MS = 3000
const REFRESH_TIMEOUT_MS = 20_000
// The API can keep answering "not yet" for up to a minute after the payment arrives.
const PAYMENT_ATTEMPTS = 18
const PAYMENT_RETRY_MS = 5000

const SUMMARY = {
  checking: 'Checking your upgrade with Capann…',
  paid: 'Premium is active. You can close this tab.',
  pending: 'Capann hasn’t seen your payment yet.',
  'signed-out': 'Capann isn’t signed in in this browser.',
  'no-extension': 'Sign in to Capann with the email you used at checkout.',
  error: '',
}

export default function UpgradedPage() {
  usePrivatePage('Upgrade · Capann')

  const [searchParams] = useSearchParams()
  const checkoutId = searchParams.get('checkout_id') || ''
  const [state, setState] = useState({ status: 'checking' })
  // Whether the payment arrived: 'checking', 'paid', or 'unknown' (no checkout
  // in the address, or not reported after a while).
  const [payment, setPayment] = useState(checkoutId ? 'checking' : 'unknown')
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

  useEffect(() => {
    if (!checkoutId) return undefined
    const controller = new AbortController()
    const { signal } = controller
    let timer = 0

    async function check() {
      for (let attempt = 1; attempt <= PAYMENT_ATTEMPTS; attempt++) {
        try {
          const { paid } = await checkoutStatus(API_URL, checkoutId, { signal })
          if (signal.aborted) return
          if (paid) {
            setPayment('paid')
            return
          }
        } catch {
          // Offline or a server problem: the next try may work.
          if (signal.aborted) return
        }
        if (attempt < PAYMENT_ATTEMPTS) {
          await new Promise((resolve) => {
            timer = setTimeout(resolve, PAYMENT_RETRY_MS)
          })
        }
      }
      setPayment('unknown')
    }

    check()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [checkoutId, run])

  function checkAgain() {
    setState({ status: 'checking' })
    if (checkoutId && payment !== 'paid') setPayment('checking')
    setRun((value) => value + 1)
  }

  const { status } = state
  const active = status === 'paid'
  const received = !active && payment === 'paid'
  const noCapann = status === 'no-extension'
  // Nothing to say yet: the payment, or Capann, is still being checked.
  const waiting = status === 'checking' || (noCapann && payment === 'checking')
  const checkAgainButton = <RetryButton small onClick={checkAgain} />

  let title = 'Finishing your upgrade'
  let lead = 'Thanks for upgrading. Capann is confirming your payment.'
  if (active) {
    title = 'Premium is active'
    lead = 'Stopping a recording now gives you a link. You can close this tab.'
  } else if (received) {
    title = 'Payment received'
    lead = 'Thanks for upgrading. Premium is ready for the email you paid with.'
  }

  let summary = SUMMARY[status]
  if (waiting) summary = noCapann ? 'Waiting for your payment to be confirmed…' : SUMMARY.checking
  else if (received) summary = `Payment received. ${SUMMARY[status]}`
  else if (noCapann) summary = `Your payment isn’t confirmed yet. ${SUMMARY[status]}`

  return (
    <PremiumPage>
      {(active || received) && <DoneMark />}
      <PageTitle>{title}</PageTitle>
      <Lead>{lead}</Lead>

      <StatusLine busy quiet={!waiting}>
        {summary}
      </StatusLine>

      {status === 'pending' && (
        <Notices>
          <Notice
            title={received ? 'Capann is still turning Premium on' : 'Your payment hasn’t reached Capann yet'}
            actions={checkAgainButton}
          >
            {received
              ? 'It usually takes less than a minute. If it doesn’t change, check that Capann is signed in with the email you paid with.'
              : 'It usually arrives within a minute. Capann also checks again when you go back to the tab where you started.'}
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

      {noCapann && !waiting && (
        <>
          <Notices>
            {!received && (
              <Notice title="Your payment isn’t confirmed yet">
                If you’ve paid, you don’t need to pay again. It can take a few minutes to arrive.
              </Notice>
            )}
            <Notice title="Sign in to Capann to use Premium">
              Open Capann’s Record view and sign in with the email you used at checkout. If it doesn’t offer to sign you
              in, this browser doesn’t have Capann Premium: install it, then sign in.
            </Notice>
          </Notices>
          <Actions>
            <InstallButton />
            <RetryButton onClick={checkAgain} />
          </Actions>
        </>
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
