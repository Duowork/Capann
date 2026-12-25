import { useState } from 'react'
import { PAY_PER_DAY } from '@capann/contract'
import Button from '../../components/ui/Button.jsx'
import RangeSlider from '../../components/ui/RangeSlider.jsx'
import { CheckList, PlanCard } from '../../components/ui/Plan.jsx'
import { getCapannLink } from '../../components/frame/links.js'
import { MONTHLY_OPEN, PAY_PER_DAY_OPEN } from '../../premium/config.js'
import { EmailCheckout, MonthlyCheckout } from './EmailCheckout.jsx'
import { formatUsd, MONTHLY_LABEL, MONTHLY_PRICE } from './prices.js'
import { useCheckout } from './use-checkout.js'

// Pay-per-day is priced above the monthly rate (about $0.33 a day) so the
// subscription stays the discount. It is sold on the website only.
const { usd: DAY_PRICE, minDays: MIN_DAYS, maxDays: MAX_DAYS } = PAY_PER_DAY
const DEFAULT_DAYS = 7

const FREE_FEATURES = [
  'Draw, highlight, write, and comment on any page',
  'Laser pointer, spotlight, and zoom lens',
  'Select, move, resize, and erase marks',
  'PNG and area screenshots',
  'Record the tab with camera, mic, and tab audio',
  'Recordings up to 3 minutes, saved to your device',
  'Keyboard shortcuts',
]

const DAY_FEATURES = [
  'Everything in Premium, for the days you pay for',
  `${formatUsd(DAY_PRICE)} a day, ${MIN_DAYS} to ${MAX_DAYS} days`,
  'Pay once, no subscription',
]

const PREMIUM_FEATURES = [
  'Everything in Free',
  'Recordings longer than 3 minutes',
  'Screenshots and recordings as links, copied for you',
  'Anyone can open them, no account needed',
  'Play back any link in one click',
  'Links clear themselves after seven days',
  'Marks that scroll with the page',
  'Styled screenshots',
]

const dayWords = (days) => `${days} days`

/**
 * Pay-per-day: Premium for MIN_DAYS–MAX_DAYS days at DAY_PRICE a day. The
 * price, the slider's words and the button follow the days. The note under
 * the button: when Premium ends, or (once the days cost more than a month)
 * that monthly is cheaper; at MAX_DAYS the card offers the subscription first.
 * Paying works like the monthly button (EmailCheckout): Capann's own address
 * when it is signed in here, otherwise a checkout link by email, and an
 * address with a subscription gets a note instead of a checkout (days can only
 * be bought once it has ended).
 * Without MONTHLY_OPEN it doesn't suggest the subscription.
 * Until PAY_PER_DAY_OPEN the button is a placeholder, like before.
 */
function PayPerDayPlan() {
  const [days, setDays] = useState(DEFAULT_DAYS)
  const checkout = useCheckout()
  const total = days * DAY_PRICE
  const price = formatUsd(total)
  const full = days === MAX_DAYS
  const monthlySaves = MAX_DAYS * DAY_PRICE - MONTHLY_PRICE
  const note = full && MONTHLY_OPEN ? '' : MONTHLY_OPEN && total > MONTHLY_PRICE ? `Premium monthly is cheaper: ${MONTHLY_LABEL} for the whole month.` : `Premium ends after ${dayWords(days)}.`
  const payLabel = `Pay ${price} for ${dayWords(days)}`

  const foot = (
    <>
      {full && MONTHLY_OPEN && (
        <div className="lp-month-switch">
          <p className="lp-month">
            <b>
              {MAX_DAYS} days is {price}.
            </b>
            Premium monthly is {MONTHLY_LABEL}, {formatUsd(monthlySaves, { cents: false })} less for the same month. Subscribe instead?
          </p>
          <MonthlyCheckout>Subscribe for {MONTHLY_LABEL} a month</MonthlyCheckout>
        </div>
      )}
      {PAY_PER_DAY_OPEN ? (
        <EmailCheckout checkout={checkout} days={days} variant="secondary" note={note}>
          {payLabel}
        </EmailCheckout>
      ) : (
        <>
          <Button variant="secondary" block href="#pricing">
            {payLabel}
          </Button>
          {note && <p className="cp-plan__note">{note}</p>}
        </>
      )}
      <p className="cp-sr" aria-live="polite">
        {full && MONTHLY_OPEN ? `${MAX_DAYS} days is ${price}. Premium monthly is ${MONTHLY_LABEL}. Subscribe, or pay for ${MAX_DAYS} days.` : ''}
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
        onChange={setDays}
        format={dayWords}
        valueText={`${dayWords(days)}, ${price}`}
        disabled={checkout.busy}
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
              MONTHLY_OPEN ? (
                <>
                  <MonthlyCheckout>Get Premium</MonthlyCheckout>
                  <p className="cp-plan__note">Billed monthly.</p>
                </>
              ) : (
                <Button block disabled>
                  Coming soon
                </Button>
              )
            }
          >
            <CheckList items={PREMIUM_FEATURES} />
          </PlanCard>
        </div>
      </div>
    </section>
  )
}
