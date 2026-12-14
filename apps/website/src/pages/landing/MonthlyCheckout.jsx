import { useEffect, useId, useRef, useState } from 'react'
import { ApiError } from '@capann/api-client'
import Button from '../../components/ui/Button.jsx'
import { emailCheckoutLink, monthlyCheckoutThroughCapann } from '../../premium/checkout.js'
import { CHECKOUT_FAILED, useCheckout } from './use-checkout.js'

const INVALID_EMAIL = 'Enter a valid email address.'
const NOT_SENT = 'The email didn’t send. Try again in a moment.'
const ALREADY_ACTIVE = 'Premium is already active in Capann on this browser.'

const messageFor = (failure, fallback) => (failure instanceof ApiError ? failure.message : fallback)

/**
 * "Get Premium" and "Subscribe for $10 a month": Bachs' monthly checkout, in
 * this tab. Checkout is for an address someone has proven, so nobody pays
 * twice. When Capann is signed in in this browser it makes the checkout for its
 * own address (busy "Opening checkout…"). Otherwise the button gives way to an
 * email field (focused), and the visitor gets a checkout link by email, which
 * /verify opens. Errors are inline, as on the Pay-per-day button.
 */
export default function MonthlyCheckout({ children }) {
  const id = useId()
  const inputId = `${id}-email`
  const errorId = `${id}-err`
  const inputRef = useRef(null)
  const sentRef = useRef(null)
  const { busy, open } = useCheckout()
  // 'button' → 'email' (no signed-in Capann) → 'sent'
  const [step, setStep] = useState('button')
  const [sentTo, setSentTo] = useState('')
  const [error, setError] = useState('')
  const [note, setNote] = useState('')

  // The control the visitor used is gone: carry on where the next step is.
  useEffect(() => {
    if (step === 'email') inputRef.current?.focus()
    if (step === 'sent') sentRef.current?.focus()
  }, [step])

  async function subscribe() {
    setError('')
    setNote('')
    let outcome = null
    try {
      const left = await open(async () => {
        outcome = await monthlyCheckoutThroughCapann()
        return outcome.status === 'checkout' ? outcome.url : null
      })
      if (left) return
    } catch (failure) {
      setError(messageFor(failure, CHECKOUT_FAILED))
      return
    }
    if (outcome?.status === 'already-paid') setNote(ALREADY_ACTIVE)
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
    let sent = false
    try {
      // Nothing to open here: the link in the email opens checkout.
      await open(async (signal) => {
        await emailCheckoutLink(email, signal)
        sent = true
        return null
      })
    } catch (failure) {
      setError(messageFor(failure, NOT_SENT))
      return
    }
    if (sent) {
      setSentTo(email)
      setStep('sent')
    }
  }

  const errorLine = (
    <p className="cp-inline-error" id={errorId} role="alert" hidden={!error}>
      {error}
    </p>
  )

  if (step === 'sent') {
    return (
      <div className="lp-sent">
        <p className="lp-sent__text" ref={sentRef} tabIndex={-1}>
          <b>Check your email</b>
          We sent a checkout link to {sentTo}. It works once, for 15 minutes.
        </p>
        <button type="button" className="cp-link cp-link--muted lp-sent__again" onClick={() => setStep('email')}>
          Use a different email
        </button>
      </div>
    )
  }

  if (step === 'email') {
    return (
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
            defaultValue={sentTo}
            aria-invalid={error ? true : undefined}
            aria-describedby={errorId}
          />
        </div>
        <Button type="submit" block busy={busy} aria-disabled={busy || undefined}>
          {busy ? 'Sending…' : 'Email me a checkout link'}
        </Button>
        {errorLine}
      </form>
    )
  }

  return (
    <>
      <Button block busy={busy} aria-disabled={busy || undefined} aria-describedby={errorId} onClick={subscribe}>
        {busy ? 'Opening checkout…' : children}
      </Button>
      {errorLine}
      {/* Not an error, so not red: a plain note, announced once. */}
      <p className="cp-plan__note" aria-hidden="true" hidden={!note}>
        {note}
      </p>
      <p className="cp-sr" role="status">
        {note}
      </p>
    </>
  )
}
