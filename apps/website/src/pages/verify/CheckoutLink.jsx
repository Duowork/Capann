import { useEffect, useRef, useState } from 'react'
import { ApiError, exchangeLoginToken, startCheckout } from '@capann/api-client'
import Button from '../../components/ui/Button.jsx'
import { Notice } from '../../components/ui/Feedback.jsx'
import TextLink from '../../components/ui/TextLink.jsx'
import { API_URL } from '../../premium/config.js'
import { findExtension, handOffSession } from '../../premium/extension.js'
import { usePrivatePage } from '../../premium/usePrivatePage.js'
import { Actions, DoneMark, Lead, Notices, PageTitle, PremiumPage, StatusLine } from '../../premium/PremiumLayout.jsx'
import { MONTHLY_LABEL } from '../landing/prices.js'

// /verify?token=…&next=checkout — the checkout link the pricing section emails
// when Capann isn't signed in in the visitor's browser.
//
// The token is an ordinary single-use sign-in token, so it is exchanged only
// when the visitor clicks Continue (email scanners open links). Its session
// proves the address, which lets `/api/checkout` say the address already has a
// subscription instead of letting anyone pay twice. If Capann Premium is
// installed here, it is signed in with the address too, but checkout doesn't
// need it. The session stays in memory only, so Try again works without
// spending another link.

const HANDOFF_TIMEOUT_MS = 30_000
const CHECKOUT_FAILED = 'Checkout didn’t open. Try again in a moment.'

const PROGRESS = {
  exchanging: 'Confirming your link…',
  checking: 'Looking for Capann in this browser…',
  'handing-off': 'Signing you in to Capann…',
  opening: 'Opening checkout…',
}

const NewLink = () => <TextLink to="/#pricing">Get a new one from Pricing</TextLink>

export default function CheckoutLink({ token }) {
  usePrivatePage('Continue to checkout')

  const [phase, setPhase] = useState({ step: 'idle' })
  const sessionRef = useRef(null)
  const signedInRef = useRef(false)
  const busyRef = useRef(false)

  // Back from checkout can restore this page as it was left, still busy.
  useEffect(() => {
    function onPageShow(event) {
      if (!event.persisted) return
      busyRef.current = false
      setPhase({ step: 'idle' })
    }
    window.addEventListener('pageshow', onPageShow)
    return () => window.removeEventListener('pageshow', onPageShow)
  }, [])

  async function handleContinue() {
    if (busyRef.current) return
    busyRef.current = true
    let leaving = false
    try {
      let session = sessionRef.current
      if (!session) {
        setPhase({ step: 'exchanging' })
        try {
          session = await exchangeLoginToken(API_URL, token)
        } catch (error) {
          // TOKEN_USED, TOKEN_EXPIRED, INVALID_TOKEN, WRONG_TOKEN: the link is spent.
          if (error instanceof ApiError && error.status === 401) setPhase({ step: 'spent' })
          else setPhase({ step: 'error', message: error?.message || 'Capann couldn’t confirm your link. Try again.' })
          return
        }
        sessionRef.current = session

        // Sign Capann in with this address when it's here, so Premium shows up
        // there after paying. Checkout goes ahead either way.
        setPhase({ step: 'checking' })
        const found = await findExtension()
        if (found.status === 'premium') {
          setPhase({ step: 'handing-off' })
          try {
            const reply = await handOffSession(found.id, session.token, HANDOFF_TIMEOUT_MS)
            signedInRef.current = Boolean(reply?.ok)
          } catch (error) {
            console.warn('[capann] signing Capann in before checkout failed', error)
          }
        }
      }

      setPhase({ step: 'opening' })
      try {
        const { url } = await startCheckout(API_URL, session.token)
        leaving = true
        window.location.assign(url)
      } catch (error) {
        if (error instanceof ApiError && error.code === 'ALREADY_PAID') {
          setPhase({ step: 'already', email: session.email, signedIn: signedInRef.current })
        } else if (error instanceof ApiError && error.status === 401) {
          sessionRef.current = null
          setPhase({ step: 'spent' })
        } else {
          setPhase({ step: 'error', message: error instanceof ApiError ? error.message : CHECKOUT_FAILED })
        }
      }
    } finally {
      // Leaving for checkout: stay busy until the page goes.
      if (!leaving) busyRef.current = false
    }
  }

  if (!token) {
    return (
      <PremiumPage>
        <PageTitle>Continue to checkout</PageTitle>
        <Notices>
          <Notice tone="error" role="alert" title="This page needs the checkout link from your email">
            Open the link in the email Capann sent you. <NewLink />.
          </Notice>
        </Notices>
      </PremiumPage>
    )
  }

  if (phase.step === 'already') {
    const summary = `${phase.email} already has a Premium subscription, so there’s nothing to pay.`
    return (
      <PremiumPage>
        <DoneMark />
        <PageTitle>You already have Premium</PageTitle>
        <Lead>
          <strong>{phase.email}</strong> already has a Premium subscription, so there’s nothing to pay.
        </Lead>
        <StatusLine quiet>{summary}</StatusLine>
        <Notices>
          {phase.signedIn ? (
            <Notice tone="success">Capann is signed in with this address. Stopping a recording gives you a link.</Notice>
          ) : (
            <Notice>Sign in from Capann’s Record view with this address to use it.</Notice>
          )}
        </Notices>
      </PremiumPage>
    )
  }

  const busy = phase.step in PROGRESS
  const spent = phase.step === 'spent'
  const failed = phase.step === 'error'

  return (
    <PremiumPage>
      <PageTitle>Continue to checkout</PageTitle>
      <Lead>
        Continue to pay for Capann Premium, {MONTHLY_LABEL} a month. This link works once and expires 15 minutes after
        it was sent.
      </Lead>

      <StatusLine busy={busy} quiet={!busy}>
        {busy ? PROGRESS[phase.step] : ''}
      </StatusLine>

      {spent && (
        <Notices>
          <Notice tone="error" role="alert" title="Link expired">
            This checkout link has expired or was already used. <NewLink />.
          </Notice>
        </Notices>
      )}

      {failed && (
        <Notices>
          <Notice tone="error" role="alert" title="Checkout didn’t open">
            {phase.message}
          </Notice>
        </Notices>
      )}

      {!spent && (
        <Actions>
          <Button busy={busy} disabled={busy} onClick={handleContinue}>
            {busy ? 'Opening checkout…' : failed ? 'Try again' : 'Continue to checkout'}
          </Button>
        </Actions>
      )}
    </PremiumPage>
  )
}
