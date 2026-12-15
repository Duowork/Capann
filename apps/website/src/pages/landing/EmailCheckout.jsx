import { useEffect, useId, useRef, useState } from 'react'
import { ApiError } from '@capann/api-client'
import Button from '../../components/ui/Button.jsx'
import { dayCheckoutThroughCapann, emailCheckoutLink, monthlyCheckoutThroughCapann } from '../../premium/checkout.js'
import { CHECKOUT_FAILED, useCheckout } from './use-checkout.js'

const INVALID_EMAIL = 'Enter a valid email address.'
const NOT_SENT = 'The email didn’t send. Try again in a moment.'
const ALREADY_ACTIVE = 'Premium is already active in Capann on this browser.'
const SUBSCRIBED = 'Your monthly subscription is active. To pay per day instead, cancel it and buy days once it ends.'

const messageFor = (failure, fallback) => (failure instanceof ApiError ? failure.message : fallback)

/**
 * A checkout button: the monthly subscription, or with `days`, Pay-per-day.
 * Checkout is for an address someone has proven, so an address that already
 * subscribes is told so before it pays anything. When Capann is signed in in
 * this browser it makes the checkout for its own address (busy "Opening
 * checkout…"). Otherwise the button gives way to an email field (focused), and
 * the visitor gets a checkout link by email, which /verify opens. Errors are
 * inline.
 *
 * `checkout` is the page's `useCheckout()`, so the card can follow `busy`.
 * `note` is the plain line under the button; the "already paid" note replaces
 * it. Changing `days` clears an error or note, and after a link was sent, it
 * offers the form again, for a link with the new days.
 */
export function EmailCheckout({ checkout, days, variant, note = '', children }) {
  const id = useId()
  const inputId = `${id}-email`
  const errorId = `${id}-err`
  const inputRef = useRef(null)
  const sentRef = useRef(null)
  const { busy, open } = checkout
  // 'button' → 'email' (no signed-in Capann) → 'sent'
  const [step, setStep] = useState('button')
  const [sent, setSent] = useState(null)
  const [error, setError] = useState('')
  const [already, setAlready] = useState(false)
  const [shownDays, setShownDays] = useState(days)

  if (shownDays !== days) {
    setShownDays(days)
    setError('')
    setAlready(false)
  }

  // The control the visitor used is gone: carry on where the next step is.
  // Not when only the days changed, so the slider keeps the focus.
  useEffect(() => {
    if (step === 'email') inputRef.current?.focus()
  }, [step])
  useEffect(() => {
    if (sent) sentRef.current?.focus()
  }, [sent])

  async function start() {
    setError('')
    setAlready(false)
    let outcome = null
    try {
      const left = await open(async () => {
        outcome = days === undefined ? await monthlyCheckoutThroughCapann() : await dayCheckoutThroughCapann(days)
        return outcome.status === 'checkout' ? outcome.url : null
      })
      if (left) return
    } catch (failure) {
      setError(messageFor(failure, CHECKOUT_FAILED))
      return
    }
    if (outcome?.status === 'already-paid') setAlready(true)
    else setStep('email')
  }

  async function sendLink(event) {
    event.preventDefault()
    if (busy) return
    setError('')
    const input = inputRef.current
    if (!input.checkValidity()) {
      setError(INVALID_EMAIL)
      input.focus()
      return
    }
    const email = input.value.trim()
    const linkDays = days
    let done = false
    try {
      // Nothing to open here: the link in the email opens checkout.
      await open(async (signal) => {
        await emailCheckoutLink(email, { days: linkDays, signal })
        done = true
        return null
      })
    } catch (failure) {
      setError(messageFor(failure, NOT_SENT))
      return
    }
    if (done) {
      setSent({ email, days: linkDays })
      setStep('sent')
    }
  }

  const alreadyNote = days === undefined ? ALREADY_ACTIVE : SUBSCRIBED
  const shownNote = already ? alreadyNote : note
  const foot = (
    <>
      <p className="cp-inline-error" id={errorId} role="alert" hidden={!error}>
        {error}
      </p>
      {/* Not an error, so not red: a plain note, the "already paid" one announced once. */}
      <p className="cp-plan__note" aria-hidden={already || undefined} hidden={!shownNote}>
        {shownNote}
      </p>
      <p className="cp-sr" role="status">
        {already ? alreadyNote : ''}
      </p>
    </>
  )

  // A link sent for other days than the card shows now: offer the form again.
  if (step === 'sent' && sent?.days === days) {
    return (
      <>
        <div className="lp-sent">
          <p className="lp-sent__text" ref={sentRef} tabIndex={-1}>
            <b>Check your email</b>
            We sent a checkout link {days === undefined ? '' : `for ${days} days `}to {sent.email}. It works once, for 15
            minutes.
          </p>
          <button type="button" className="cp-link cp-link--muted lp-sent__again" onClick={() => setStep('email')}>
            Use a different email
          </button>
        </div>
        {foot}
      </>
    )
  }

  if (step !== 'button') {
    return (
      <>
        <form className="lp-email" noValidate onSubmit={sendLink}>
          <div className="lp-email__field">
            <label className="lp-email__label" htmlFor={inputId}>
              Email for Premium
            </label>
            <input
              ref={inputRef}
              id={inputId}
              className="lp-email__input"
              type="email"
              name="email"
              autoComplete="email"
              spellCheck={false}
              required
              readOnly={busy}
              defaultValue={sent?.email ?? ''}
              aria-invalid={error ? true : undefined}
              aria-describedby={errorId}
            />
          </div>
          <Button type="submit" variant={variant} block busy={busy} aria-disabled={busy || undefined}>
            {busy ? 'Sending…' : 'Email me a checkout link'}
          </Button>
        </form>
        {foot}
      </>
    )
  }

  return (
    <>
      <Button
        variant={variant}
        block
        busy={busy}
        aria-disabled={busy || undefined}
        aria-describedby={errorId}
        onClick={start}
      >
        {busy ? 'Opening checkout…' : children}
      </Button>
      {foot}
    </>
  )
}

/** "Get Premium" and "Subscribe for $10 a month": the monthly subscription's checkout. */
export function MonthlyCheckout({ children }) {
  const checkout = useCheckout()
  return <EmailCheckout checkout={checkout}>{children}</EmailCheckout>
}
