import { useEffect, useRef, useState } from 'react'
import { ApiError, startDayCheckout } from '@capann/api-client'
import { PAY_PER_DAY } from '@capann/contract'
import Button from '../../components/ui/Button.jsx'
import RangeSlider from '../../components/ui/RangeSlider.jsx'
import { CheckList, PlanCard } from '../../components/ui/Plan.jsx'
import { getCapannLink } from '../../components/frame/links.js'
import { API_URL, PAY_PER_DAY_OPEN } from '../../premium/config.js'
import { formatUsd, MONTHLY_LABEL, MONTHLY_PRICE } from './prices.js'

// Pay-per-day is priced above the monthly rate (about $0.33 a day) so the
// subscription stays the discount. It is sold on the website only.
const { usd: DAY_PRICE, minDays: MIN_DAYS, maxDays: MAX_DAYS } = PAY_PER_DAY
const DEFAULT_DAYS = 7
/** The monthly checkout (Phase 7 builds the page). Monthly needs a sign-in, which only the extension has. */
const MONTHLY_CHECKOUT_PATH = '/premium'
const CHECKOUT_FAILED = 'Checkout didn’t open. Try again in a moment.'

const FREE_FEATURES = [
  'Draw, highlight, write, and comment on any page',
  'Laser pointer, spotlight, and zoom lens',
  'Select, move, resize, and erase marks',
  'PNG and area screenshots',
  'Record the tab with camera, mic, and tab audio',
  'Recordings saved to your device',
  'Keyboard shortcuts',
]

const DAY_FEATURES = [
  'Everything in Premium, for the days you pay for',
  `${formatUsd(DAY_PRICE)} a day, ${MIN_DAYS} to ${MAX_DAYS} days`,
  'Pay once, no subscription',
]

const PREMIUM_FEATURES = [
  'Everything in Free',
  'Recordings as links, copied when you stop',
  'Anyone can watch, no account needed',
  'Play back any link in one click',
  'Links last seven days',
  'Marks that scroll with the page',
  'Styled screenshots',
]

const dayWords = (days) => `${days} days`

/**
 * Opens Bachs' checkout for a number of days, in this tab. `open` resolves
 * once the browser is on its way there (the button stays busy) and rejects
 * when checkout didn't open. Going back to this page resets it.
 */
function useDayCheckout() {
  const requestRef = useRef(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    // Going back from checkout can restore this page exactly as it was left.
    function onPageShow(event) {
      if (event.persisted) setBusy(false)
    }
    window.addEventListener('pageshow', onPageShow)
    return () => {
      window.removeEventListener('pageshow', onPageShow)
      requestRef.current?.abort()
    }
  }, [])

  async function openCheckout({ days }) {
    const controller = new AbortController()
    requestRef.current = controller
    setBusy(true)
    try {
      const { url } = await startDayCheckout(API_URL, days, { signal: controller.signal })
      window.location.assign(url)
    } catch (error) {
      // Aborted: this page is going away, so there is nothing to show.
      if (controller.signal.aborted) return
      setBusy(false)
      throw error
    }
  }

  return { busy, openCheckout }
}

/**
 * Pay-per-day: Premium for MIN_DAYS–MAX_DAYS days at DAY_PRICE a day. The
 * price, the slider's words and the button follow the days. The note under
 * the button: when Premium ends, or (once the days cost more than a month)
 * that monthly is cheaper; at MAX_DAYS the card offers the subscription first.
 * Paying opens Bachs' checkout, which asks for the email that gets Premium.
 * Until PAY_PER_DAY_OPEN the button is a placeholder, like before.
 */
function PayPerDayPlan() {
  const [days, setDays] = useState(DEFAULT_DAYS)
  const [error, setError] = useState('')
  const { busy, openCheckout } = useDayCheckout()
  const total = days * DAY_PRICE
  const price = formatUsd(total)
  const full = days === MAX_DAYS
  const monthlySaves = MAX_DAYS * DAY_PRICE - MONTHLY_PRICE
  const note = full ? '' : total > MONTHLY_PRICE ? `Premium monthly is cheaper: ${MONTHLY_LABEL} for the whole month.` : `Premium ends after ${dayWords(days)}.`
  const payLabel = busy ? 'Opening checkout…' : `Pay ${price} for ${dayWords(days)}`

  async function pay() {
    setError('')
    try {
      await openCheckout({ plan: 'per-day', days })
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : CHECKOUT_FAILED)
    }
  }

  const foot = (
    <>
      {full && (
        <div className="lp-month-switch">
          <p className="lp-month">
            <b>
              {MAX_DAYS} days is {price}.
            </b>
            Premium monthly is {MONTHLY_LABEL}, {formatUsd(monthlySaves, { cents: false })} less for the same month. Subscribe instead?
          </p>
          <Button to={MONTHLY_CHECKOUT_PATH} block>
            Subscribe for {MONTHLY_LABEL} a month
          </Button>
        </div>
      )}
      {PAY_PER_DAY_OPEN ? (
        <Button variant="secondary" block busy={busy} aria-disabled={busy || undefined} aria-describedby="ppd-err" onClick={pay}>
          {payLabel}
        </Button>
      ) : (
        <Button variant="secondary" block href="#pricing">
          {payLabel}
        </Button>
      )}
      <p className="cp-inline-error" id="ppd-err" role="alert" hidden={!error}>
        {error}
      </p>
      {note && <p className="cp-plan__note">{note}</p>}
      <p className="cp-sr" aria-live="polite">
        {full ? `${MAX_DAYS} days is ${price}. Premium monthly is ${MONTHLY_LABEL}. Subscribe, or pay for ${MAX_DAYS} days.` : ''}
      </p>
    </>
  )

  return (
    <PlanCard name="Pay-per-day" amount={price} unit={`for ${dayWords(days)}`} foot={foot} className="lp-ppd">
      <RangeSlider
        id="ppd-days"
        label="Days"
        min={MIN_DAYS}
        max={MAX_DAYS}
        value={days}
        onChange={(next) => {
          setDays(next)
          setError('')
        }}
        format={dayWords}
        valueText={`${dayWords(days)}, ${price}`}
        disabled={busy}
      />
      <CheckList items={DAY_FEATURES} />
    </PlanCard>
  )
}

/**
 * "Start free. Upgrade to share.": Free, Pay-per-day and Premium, the page's
 * one set of cards. "Get Premium" is the one primary button (at 30 days the
 * Pay-per-day card's "Subscribe" is the one exception, being the better deal).
 * 3 columns from 1280px, 2 with Premium full width below, 1 under 768px.
 */
export default function Pricing() {
  return (
    <section className="cp-section lp-pricing" id="pricing" aria-labelledby="price-h">
      <div className="cp-col">
        <h2 className="type-section-heading lp-price-h" id="price-h">
          Start free. Upgrade to share.
        </h2>
        <div className="cp-plans">
          <PlanCard
            name="Free"
            amount="$0"
            foot={
              <Button variant="secondary" block {...getCapannLink('/')}>
                Get Capann free
              </Button>
            }
          >
            <CheckList items={FREE_FEATURES} />
          </PlanCard>
          <PayPerDayPlan />
          <PlanCard
            name="Premium"
            amount={MONTHLY_LABEL}
            unit="a month"
            featured
            foot={
              <>
                <Button to={MONTHLY_CHECKOUT_PATH} block>
                  Get Premium
                </Button>
                <p className="cp-plan__note">Billed monthly.</p>
              </>
            }
          >
            <CheckList items={PREMIUM_FEATURES} />
          </PlanCard>
        </div>
      </div>
    </section>
  )
}
