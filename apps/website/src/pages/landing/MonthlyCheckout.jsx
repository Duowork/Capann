import { useEffect, useId, useRef, useState } from 'react'
import { ApiError } from '@capann/api-client'
import Button from '../../components/ui/Button.jsx'
import { monthlyCheckoutForEmail, monthlyCheckoutThroughCapann } from '../../premium/checkout.js'
import { CHECKOUT_FAILED, useCheckout } from './use-checkout.js'

const INVALID_EMAIL = 'Enter a valid email address.'
const ALREADY_ACTIVE = 'Premium is already active in Capann on this browser.'

const messageFor = (failure) => (failure instanceof ApiError ? failure.message : CHECKOUT_FAILED)

/**
 * "Get Premium" and "Subscribe for $10 a month": Bachs' monthly checkout, in
 * this tab. Bachs needs an email to start a subscription. When Capann is
 * signed in in this browser it makes the checkout for its own address;
 * otherwise the button gives way to an email field (focused), and Premium goes
 * to the address typed there. Busy ("Opening checkout…") and inline errors as
 * on the Pay-per-day button.
 */
export default function MonthlyCheckout({ children }) {
  const id = useId()
  const inputId = `${id}-email`
  const errorId = `${id}-err`
  const inputRef = useRef(null)
  const { busy, open } = useCheckout()
  const [askEmail, setAskEmail] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')

  // The button the visitor pressed is gone: carry on in the field.
  useEffect(() => {
    if (askEmail) inputRef.current?.focus()
  }, [askEmail])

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
      setError(messageFor(failure))
      return
    }
    if (outcome?.status === 'already-paid') setNote(ALREADY_ACTIVE)
    else setAskEmail(true)
  }

  async function submitEmail(event) {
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
    try {
      await open((signal) => monthlyCheckoutForEmail(email, signal))
    } catch (failure) {
      setError(messageFor(failure))
    }
  }

  const errorLine = (
    <p className="cp-inline-error" id={errorId} role="alert" hidden={!error}>
      {error}
    </p>
  )

  if (askEmail) {
    return (
      <form className="lp-email" noValidate onSubmit={submitEmail}>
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
            aria-invalid={error ? true : undefined}
            aria-describedby={errorId}
          />
        </div>
        <Button type="submit" block busy={busy} aria-disabled={busy || undefined}>
          {busy ? 'Opening checkout…' : 'Continue to checkout'}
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
