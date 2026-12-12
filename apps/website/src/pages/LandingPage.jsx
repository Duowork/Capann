import { Fragment, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { CheckCircle, ImageSquare, Play, PlusCircle, Timer } from '@phosphor-icons/react'
import { ApiError, startDayCheckout } from '@capann/api-client'
import { PAY_PER_DAY } from '@capann/contract'
import { API_URL, PAY_PER_DAY_OPEN } from '../premium/config.js'
import styledScreenshotShot from '../assets/product/styled-screenshot.webp'
import HeroIntro from './landing/HeroIntro.jsx'
import Statement from './landing/Statement.jsx'
import AudiencePanel from './landing/AudiencePanel.jsx'
import FeatureDeck from './landing/FeatureDeck.jsx'
import { formatUsd, MONTHLY_LABEL, MONTHLY_PRICE } from './landing/prices.js'
import './landing/landing.css'

// The top half (hero, statement, audience tabs, feature deck) is the redesign's,
// in ./landing/ (styles: ./landing/landing.css). The sections below it keep the
// older design until the next phase. Design rules for this page live in
// .agents/skills/ai-slop-design and the "Design approach" in
// apps/website/AGENTS.md: headings without labels above them, one colour per
// heading, one set of cards (pricing), buttons only in the header, hero, and
// plans, Phosphor icons in the fill weight, and animation only where it
// explains something. Agreed exception: the tilted illustrations in
// "Why go Premium?".

/** The page's column. The Premium panel is the one section that breaks out of it. */
const CONTAINER = 'max-w-[1280px] mx-auto px-[clamp(20px,5vw,56px)]'
const PANEL = 'mx-[clamp(8px,1.6vw,24px)] rounded-[clamp(28px,3.2vw,48px)]'
const SECTION_SPACE = 'pb-[clamp(96px,13vw,176px)]'
/** Anchor targets land under the floating header. */
const ANCHOR = 'scroll-mt-28'
const H2 = 'cp-heading'
// Components from @capann/design (packages/design/capann.css).
const BUTTON_PRIMARY = 'cp-button cp-button--primary'
const BUTTON_SECONDARY = 'cp-button cp-button--secondary'
const TEXT_LINK = 'cp-link'

// Pay-per-day is priced above the monthly rate (about $0.33 a day) so the
// subscription stays the discount. It is sold on the website only. The monthly
// price is in ./landing/prices.js.
const { usd: DAY_PRICE, minDays: MIN_DAYS, maxDays: MAX_DAYS } = PAY_PER_DAY
const DEFAULT_DAYS = 7

const FREE_FEATURES = [
  'Draw, highlight, write, and comment on any page',
  'Laser pointer, spotlight, and zoom lens',
  'Select, move, resize, and erase marks',
  'PNG and area screenshots',
  'Record the tab with camera, mic, and tab audio',
  'Recordings saved to your device',
  'Keyboard shortcuts',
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

// Global shortcuts (Chrome commands): one meaning normally, another while recording.
const SHORTCUTS = [
  { keys: ['Alt', 'Shift', 'S'], action: 'Open Capann', recording: 'Stop and save' },
  { keys: ['Alt', 'Shift', 'T'], action: 'Next tool', recording: 'Pause or resume' },
  { keys: ['Alt', 'Shift', 'C'], action: 'Clear the tab’s marks', recording: 'Discard the recording' },
  { keys: ['Esc'], action: 'Stop drawing, keep the marks', note: 'Cancels a comment or text you’re typing' },
]

// Shortcuts inside Capann's panel.
const PANEL_SHORTCUTS = [
  { keys: ['Mod', 'D'], action: 'Duplicate' },
  { keys: ['Delete'], action: 'Delete' },
  { keys: ['Enter'], action: 'Send a comment' },
  { keys: ['Shift', 'Enter'], action: 'New line' },
]

const IS_MAC =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.userAgentData?.platform || navigator.platform || '')
// Chrome maps the extension's Alt shortcuts to Option on a Mac.
const KEY_LABELS = IS_MAC
  ? { Alt: '⌥ Option', Shift: '⇧ Shift', Mod: '⌘ Cmd', Enter: '↩ Return', Delete: '⌫ Delete' }
  : { Mod: 'Ctrl' }

const FAQS = [
  ['Is Capann free?', 'Yes. Every annotation tool, the laser pointer, spotlight, and zoom lens, PNG and area screenshots, keyboard shortcuts, and recording the tab to your device are free.'],
  ['What does Premium add?', 'Links for your recordings that play back in one click, marks that scroll with the page, and styled screenshots. It costs $10 a month.'],
  ['Is Premium a subscription?', 'Premium monthly is a $10 subscription. Pay-per-day gives you the same Premium for 2 to 30 days at $0.50 a day, with no subscription. Annotating, screenshots, and recording stay free either way.'],
  ['Which is cheaper, monthly or Pay-per-day?', 'Up to 20 days, Pay-per-day costs the same or less. From 21 days, Premium monthly at $10 is cheaper: 30 days by the day is $15.00.'],
  ['How long do shared links last?', 'Seven days. Video files you save to your device never expire.'],
  ['Can other people watch a shared recording?', 'Yes. Anyone with the link can watch, without installing Capann or creating an account.'],
  ['Do my annotations scroll with the page?', 'With Premium they do: each mark stays on what it points at. On the free plan, marks stay fixed on the screen while the page moves underneath.'],
  ['Do my annotations change the web page?', 'No. They float above the page and disappear when you clear them.'],
  ['Will my annotations disappear if I switch tabs or refresh?', 'No. They stay on that tab through switches and reloads until you clear them, or press Alt+Shift+C.'],
  ['Which browsers does Capann work on?', 'Chromium browsers: Chrome, Edge, and Brave.'],
]

/**
 * "Why go Premium?": a full-screen light panel (brand paper) with a plain
 * headline in the middle and Premium's benefits as tilted illustrations around
 * it from 1280px up (a grid under the headline below that). Three are drawn in
 * HTML; the styled screenshot is real (made with Capann's Screenshot tool).
 * The only motion is the scrolling vignette, because it shows the feature.
 */
function PremiumPanel() {
  return (
    <section
      id="premium"
      aria-labelledby="premium-title"
      // The section space above it is the redesign's (`cp-section`), which pads the top of each section.
      className={`${PANEL} relative overflow-clip bg-inverse text-on-inverse ${ANCHOR} mt-[clamp(96px,12vw,176px)] mb-[clamp(96px,13vw,176px)] xl:min-h-[max(100svh,880px)]`}
    >
      <div className="relative z-[1] flex flex-col items-center px-6 pt-[clamp(72px,10vw,112px)] pb-14 text-center xl:absolute xl:inset-0 xl:justify-center xl:p-0 xl:pointer-events-none">
        <div className="flex flex-col items-center max-w-[520px] xl:pointer-events-auto">
          <h2 id="premium-title" className="m-0 text-inherit font-medium tracking-[-0.03em] leading-[1.02] text-balance text-[clamp(44px,5.6vw,80px)]">
            Why go Premium?
          </h2>
          <p className="mt-6 mb-0 text-[18px] leading-[1.6] text-on-inverse/70 text-balance">
            Annotating, screenshots, and recording are free. Premium is for when your work leaves your screen.
          </p>
          <p className="mt-6 mb-0 text-[16px]">
            {MONTHLY_LABEL} a month, or {formatUsd(DAY_PRICE)} a day for {MIN_DAYS} days or more.{' '}
            <a href="#pricing" className="underline decoration-on-inverse/30 underline-offset-[5px] hover:decoration-on-inverse transition-colors">
              See pricing
            </a>
          </p>
        </div>
      </div>

      <ul className="relative grid gap-7 m-0 px-5 pb-8 list-none sm:grid-cols-2 sm:gap-6 sm:px-8 sm:pb-10 lg:grid-cols-3 xl:static xl:p-0">
        <li
          className="float-card rounded-[28px] bg-ink text-paper p-5 shadow-[0_30px_60px_rgba(20,20,23,0.28)] xl:absolute xl:left-[4.5%] xl:top-[8%] xl:w-[clamp(236px,18vw,320px)]"
          style={{ '--tilt': '-7deg' }}
        >
          <div aria-hidden="true" className="relative aspect-video overflow-hidden rounded-[18px] bg-white/[0.08]">
            <div className="absolute left-4 top-4 h-2 w-1/2 rounded-full bg-white/15" />
            <div className="absolute left-4 top-8 h-2 w-1/3 rounded-full bg-white/10" />
            <div className="absolute right-4 bottom-4 h-10 w-16 rounded-sm border-2 border-hl" />
            <span className="absolute inset-0 m-auto grid h-14 w-14 place-items-center rounded-full bg-draw text-ink shadow-[0_10px_30px_rgba(167,139,250,0.5)]">
              <Play size={22} weight="fill" />
            </span>
          </div>
          <div aria-hidden="true" className="flex items-center gap-3 mt-4 text-[12px] text-white/55 tabular-nums">
            <span>0:42</span>
            <span className="flex-1 h-1 rounded-full bg-white/10">
              <span className="block h-full w-[32%] rounded-full bg-draw" />
            </span>
            <span>2:15</span>
          </div>
          <h3 className="mt-4 mb-1 text-[15.5px] text-inherit font-medium">Play it back in one click</h3>
          <p className="m-0 text-[13.5px] leading-[1.55] text-white/55">Watch any shared recording right from your list of links.</p>
        </li>

        <li
          className="float-card rounded-[28px] bg-draw text-ink p-6 shadow-[0_30px_60px_rgba(167,139,250,0.4)] xl:absolute xl:right-[5%] xl:top-[10%] xl:w-[clamp(230px,17vw,300px)]"
          style={{ '--tilt': '6deg' }}
        >
          <div aria-hidden="true" className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-ink text-paper text-[13px] font-medium">
            <CheckCircle size={18} weight="fill" className="text-rec" />
            Link copied
          </div>
          <div aria-hidden="true" className="mt-4 px-3.5 py-2.5 rounded-sm bg-white/50 text-[12.5px] font-medium truncate">
            api.capann.duowork.tech/r/8f3c2a…
          </div>
          <div aria-hidden="true" className="inline-flex items-center gap-1.5 mt-3 px-2.5 py-1 rounded-full bg-ink/10 text-[12px] tabular-nums">
            <Timer size={13} weight="fill" />
            6d 23h left
          </div>
          <h3 className="mt-5 mb-1 text-[15.5px] text-inherit font-medium">Share a link, not a file</h3>
          <p className="m-0 text-[13.5px] leading-[1.55] text-ink/70">Stop recording and the link is copied. Anyone can watch, no Capann or account needed.</p>
        </li>

        <li
          className="float-card rounded-[28px] bg-white p-3 pb-4 shadow-[0_30px_60px_rgba(20,20,23,0.18)] sm:col-span-2 lg:order-last lg:col-span-3 lg:w-full lg:max-w-[760px] lg:justify-self-center xl:absolute xl:left-[3%] xl:bottom-[6%] xl:max-w-none xl:w-[clamp(288px,24vw,460px)]"
          style={{ '--tilt': '4deg' }}
        >
          <img
            src={styledScreenshotShot}
            width={1600}
            height={897}
            loading="lazy"
            decoding="async"
            alt="A dashboard screenshot styled with Capann: a soft lilac background, padding, rounded corners, and a shadow, with a circled approval rate, an arrow, and a comment asking to make the Pay button stand out."
            className="block w-full h-auto rounded-[18px]"
          />
          <p className="flex items-center gap-2 mt-3 mb-0 px-2 text-[13px] text-ink/70">
            <ImageSquare size={16} weight="fill" aria-hidden="true" className="flex-none text-draw" />
            <span>
              <strong className="font-medium text-ink">Styled screenshots.</strong> Made with Capann’s own Screenshot tool.
            </span>
          </p>
        </li>

        <li
          className="float-card rounded-[28px] bg-white text-ink p-5 shadow-[0_30px_60px_rgba(20,20,23,0.18)] sm:col-span-2 lg:col-span-1 xl:absolute xl:right-[4%] xl:bottom-[8%] xl:w-[clamp(230px,17vw,300px)]"
          style={{ '--tilt': '-5deg' }}
        >
          <div aria-hidden="true" className="relative h-[150px] overflow-hidden rounded-[18px] border border-ink/10 bg-brand-paper">
            <div className="scroll-demo absolute inset-x-0 top-0 flex flex-col gap-2.5 p-4">
              <span className="h-2.5 w-3/4 rounded-full bg-ink/15" />
              <span className="h-2.5 w-1/2 rounded-full bg-ink/10" />
              <span className="relative mt-1 h-9 w-[70%] rounded-sm bg-ink/10">
                <span className="absolute -inset-x-3 -inset-y-2 rounded-[50%] border-[2.5px] border-draw" />
              </span>
              <span className="h-2.5 w-2/3 rounded-full bg-ink/10" />
              <span className="h-2.5 w-3/5 rounded-full bg-ink/10" />
              <span className="h-2.5 w-1/2 rounded-full bg-ink/10" />
              <span className="h-2.5 w-3/4 rounded-full bg-ink/10" />
              <span className="h-2.5 w-2/5 rounded-full bg-ink/10" />
            </div>
          </div>
          <h3 className="mt-4 mb-1 text-[15.5px] text-inherit font-medium">Marks that scroll with the page</h3>
          <p className="m-0 text-[13.5px] leading-[1.55] text-ink/70">They stay on what they point at. On the free plan they stay put on screen.</p>
        </li>
      </ul>
    </section>
  )
}

const PLAN_CARD = 'cp-plan'

function CheckItem({ children }) {
  return (
    <li className="flex items-start gap-3 text-[15px] leading-[1.55] text-body">
      <CheckCircle size={18} weight="fill" aria-hidden="true" className="flex-none mt-[2px] text-accent" />
      <span>{children}</span>
    </li>
  )
}

function PlanHeading({ name, price, per }) {
  return (
    <>
      <h3 className="m-0 text-[18px] font-medium">{name}</h3>
      <p className="mt-5 mb-0 flex items-baseline gap-2">
        <span className="text-[44px] leading-none font-medium tracking-[-0.03em] tabular-nums">{price}</span>
        {per && <span className="text-[15px] text-muted">{per}</span>}
      </p>
    </>
  )
}

const NOT_PAYING = { opening: false, error: '' }

/** Opens Bachs' checkout for a number of days, in this tab. */
function useDayCheckout() {
  const [checkout, setCheckout] = useState(NOT_PAYING)
  const requestRef = useRef(null)

  useEffect(() => {
    // Going back from checkout can restore this page exactly as it was left.
    function onPageShow(event) {
      if (event.persisted) setCheckout(NOT_PAYING)
    }
    window.addEventListener('pageshow', onPageShow)
    return () => {
      window.removeEventListener('pageshow', onPageShow)
      requestRef.current?.abort()
    }
  }, [])

  async function pay(days) {
    const controller = new AbortController()
    requestRef.current = controller
    setCheckout({ opening: true, error: '' })
    try {
      const { url } = await startDayCheckout(API_URL, days, { signal: controller.signal })
      window.location.assign(url)
    } catch (error) {
      if (controller.signal.aborted) return
      setCheckout({
        opening: false,
        error: error instanceof ApiError ? error.message : 'Checkout didn’t open. Try again in a moment.',
      })
    }
  }

  return { ...checkout, pay, reset: () => setCheckout(NOT_PAYING) }
}

/**
 * Pay-per-day: Premium for MIN_DAYS–MAX_DAYS days at DAY_PRICE a day, priced so
 * the monthly subscription stays the discount. At MAX_DAYS the card asks whether
 * to subscribe instead. Paying opens Bachs' checkout, which asks for the email
 * that gets Premium; until PAY_PER_DAY_OPEN, the button is a placeholder like
 * the rest of the pricing section's.
 */
function PayPerDayCard() {
  const [days, setDays] = useState(DEFAULT_DAYS)
  const { opening, error, pay, reset } = useDayCheckout()
  const total = days * DAY_PRICE
  const full = days === MAX_DAYS
  const monthlySaves = MAX_DAYS * DAY_PRICE - MONTHLY_PRICE
  const dayLabel = `${days} days`
  const payLabel = `Pay ${formatUsd(total)} for ${dayLabel}`
  const payButton = PAY_PER_DAY_OPEN ? (
    <button type="button" onClick={() => pay(days)} disabled={opening} className={`${BUTTON_SECONDARY} w-full`}>
      {opening ? 'Opening checkout…' : payLabel}
    </button>
  ) : (
    <a href="#pricing" className={`${BUTTON_SECONDARY} w-full`}>
      {payLabel}
    </a>
  )
  const payError = error && (
    <p role="alert" className="mt-3 mb-0 text-center text-[13px] text-error">
      {error}
    </p>
  )

  return (
    <div className={PLAN_CARD}>
      <PlanHeading name="Pay-per-day" price={formatUsd(total)} per={`for ${dayLabel}`} />
      <div className="flex items-baseline justify-between mt-8 mb-2">
        <label htmlFor="pay-per-day-days" className="text-[14px] font-medium">
          Days
        </label>
        <span aria-hidden="true" className="text-[14px] text-accent tabular-nums">{dayLabel}</span>
      </div>
      <input
        id="pay-per-day-days"
        type="range"
        min={MIN_DAYS}
        max={MAX_DAYS}
        step={1}
        value={days}
        disabled={opening}
        onChange={(event) => {
          setDays(Number(event.target.value))
          reset()
        }}
        aria-valuetext={`${dayLabel}, ${formatUsd(total)}`}
        className="w-full h-6 accent-accent cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
      />
      <div aria-hidden="true" className="flex justify-between mt-1 text-[12px] text-muted tabular-nums">
        <span>{MIN_DAYS} days</span>
        <span>{MAX_DAYS} days</span>
      </div>
      <ul className="flex flex-col gap-3 mt-8 mb-0 p-0 list-none">
        <CheckItem>Everything in Premium, for the days you pay for</CheckItem>
        <CheckItem>{formatUsd(DAY_PRICE)} a day, {MIN_DAYS} to {MAX_DAYS} days</CheckItem>
        <CheckItem>Pay once, no subscription</CheckItem>
      </ul>
      <div className="mt-auto pt-10">
        {full ? (
          <div role="group" aria-labelledby="pay-per-day-choice">
            <p id="pay-per-day-choice" className="m-0 text-[15px] leading-[1.6] text-body">
              <strong className="font-medium text-fg">{MAX_DAYS} days is {formatUsd(total)}.</strong> Premium monthly is {MONTHLY_LABEL}, {formatUsd(monthlySaves, { cents: false })} less for the same month. Subscribe instead?
            </p>
            <div className="flex flex-col gap-2.5 mt-5">
              <a href="#premium-plan" className={BUTTON_PRIMARY}>
                Subscribe for {MONTHLY_LABEL} a month
              </a>
              {payButton}
            </div>
            {payError}
          </div>
        ) : (
          <>
            {payButton}
            {payError || (
              <p className="mt-3 mb-0 text-center text-[13px] text-muted">
                {total > MONTHLY_PRICE ? `Premium monthly is cheaper: ${MONTHLY_LABEL} for the whole month.` : `Premium ends after ${dayLabel}.`}
              </p>
            )}
          </>
        )}
      </div>
      <p aria-live="polite" className="sr-only">
        {full ? `${MAX_DAYS} days is ${formatUsd(total)}. Premium monthly is ${MONTHLY_LABEL}. Subscribe, or pay for ${MAX_DAYS} days.` : ''}
      </p>
    </div>
  )
}

/** The page's one set of cards. */
function PricingSection() {
  return (
    <section id="pricing" aria-labelledby="pricing-title" className={`${CONTAINER} ${SECTION_SPACE} ${ANCHOR}`}>
      <h2 id="pricing-title" className={`${H2} text-center`}>
        Start free. Upgrade to share.
      </h2>
      <div className="grid gap-4 mt-14 md:grid-cols-2 xl:grid-cols-3">
        <div className={PLAN_CARD}>
          <PlanHeading name="Free" price="$0" />
          <ul className="flex flex-col gap-3 mt-8 mb-0 p-0 list-none">
            {FREE_FEATURES.map((feature) => (
              <CheckItem key={feature}>{feature}</CheckItem>
            ))}
          </ul>
          <div className="mt-auto pt-10">
            <a href="#pricing" className={`${BUTTON_SECONDARY} w-full`}>
              Get Capann free
            </a>
          </div>
        </div>
        <PayPerDayCard />
        <div id="premium-plan" tabIndex={-1} className={`${PLAN_CARD} cp-plan--featured outline-none scroll-mt-32 md:col-span-2 xl:col-span-1`}>
          <PlanHeading name="Premium" price={MONTHLY_LABEL} per="a month" />
          <ul className="flex flex-col gap-3 mt-8 mb-0 p-0 list-none">
            {PREMIUM_FEATURES.map((feature) => (
              <CheckItem key={feature}>{feature}</CheckItem>
            ))}
          </ul>
          <div className="mt-auto pt-10">
            <a href="#pricing" className={`${BUTTON_PRIMARY} w-full`}>
              Get Premium
            </a>
            <p className="mt-3 mb-0 text-center text-[13px] text-muted">Billed monthly.</p>
          </div>
        </div>
      </div>
    </section>
  )
}

/** One key combination as keycaps, labelled for this computer (Option on a Mac). */
function KeyCombo({ keys, small = false }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {keys.map((key, index) => (
        <Fragment key={key}>
          {index > 0 && (
            <span aria-hidden="true" className="text-[13px] text-muted">
              +
            </span>
          )}
          <kbd
            className={`cp-keycap ${
              small ? 'min-w-[28px] h-[28px] px-2 text-[12px]' : 'min-w-[40px] h-[40px] px-3 text-[14px]'
            }`}
          >
            {KEY_LABELS[key] ?? key}
          </kbd>
        </Fragment>
      ))}
    </span>
  )
}

function ShortcutsSection() {
  return (
    <section id="shortcuts" aria-labelledby="shortcuts-title" className={`${CONTAINER} ${SECTION_SPACE} ${ANCHOR}`}>
      <h2 id="shortcuts-title" className={H2}>
        Keyboard shortcuts
      </h2>
      <ul className="grid mt-12 mb-0 p-0 list-none border-t border-line sm:grid-cols-2 lg:grid-cols-4">
        {SHORTCUTS.map((shortcut, index) => (
          <li key={shortcut.action} className={`py-8 sm:pr-8 ${index > 0 ? 'lg:pl-8 lg:border-l lg:border-line' : ''}`}>
            <KeyCombo keys={shortcut.keys} />
            <h3 className="mt-6 mb-0 text-[16px] font-medium">{shortcut.action}</h3>
            <p className="mt-2 mb-0 text-[14px] leading-[1.55] text-muted">
              {shortcut.recording ? `While recording: ${shortcut.recording}` : shortcut.note}
            </p>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-x-10 gap-y-4 pt-8 border-t border-line">
        <h3 className="m-0 text-[14px] font-medium">In the panel</h3>
        {PANEL_SHORTCUTS.map((shortcut) => (
          <span key={shortcut.action} className="inline-flex items-center gap-3 text-[14px] text-muted">
            <KeyCombo keys={shortcut.keys} small />
            {shortcut.action}
          </span>
        ))}
      </div>
    </section>
  )
}

function FaqSection() {
  return (
    // The last section: the footer's own gap (cp-footer-gap) is the space under it.
    <section id="faq" aria-labelledby="faq-title" className={`${CONTAINER} ${ANCHOR}`}>
      <div className="grid gap-x-[clamp(24px,5vw,80px)] gap-y-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div className="self-start lg:sticky lg:top-32">
          <h2 id="faq-title" className={H2}>
            Questions
          </h2>
          <Link to="/playground" className={`${TEXT_LINK} inline-block mt-6 text-[15px]`}>
            Or try every tool in the playground
          </Link>
        </div>
        <div className="border-b border-line">
          {FAQS.map(([question, answer]) => (
            <details key={question} className="group border-t border-line">
              <summary className="flex cursor-pointer list-none items-center gap-6 py-5 text-[16px] font-medium leading-[1.45] [&::-webkit-details-marker]:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                <span className="mr-auto">{question}</span>
                <PlusCircle size={22} weight="fill" aria-hidden="true" className="flex-none text-muted transition-[transform,color] duration-morph ease-morph group-open:rotate-45 group-open:text-accent motion-reduce:transition-none" />
              </summary>
              <p className="mt-0 mb-6 text-[15px] leading-[1.65] text-muted max-w-[62ch]">{answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}

export default function LandingPage() {
  const { hash } = useLocation()
  // The hash this page mounted with (arriving from another page at /#section).
  const arrivalHash = useRef(hash)

  useEffect(() => {
    document.title = 'Capann: show, don’t tell'
  }, [])

  // The section only exists once this page has rendered, so scroll to it
  // here, once. In-page links after that are the browser's to handle.
  useEffect(() => {
    const target = arrivalHash.current
    if (!target) return undefined
    const frame = requestAnimationFrame(() => document.getElementById(target.slice(1))?.scrollIntoView())
    return () => cancelAnimationFrame(frame)
  }, [])

  return (
    <div className="bg-canvas text-fg font-sans">
      <main>
        <HeroIntro />
        <Statement />
        <AudiencePanel />
        <FeatureDeck />

        <PremiumPanel />
        <PricingSection />
        <ShortcutsSection />
        <FaqSection />
      </main>
    </div>
  )
}
