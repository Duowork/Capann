import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { ArrowRight, CaretLeft, CaretRight } from '@phosphor-icons/react'
import IconButton from '../../components/ui/IconButton.jsx'
import TextLink from '../../components/ui/TextLink.jsx'
import { TRY_IT_PATH, USE_CASES, useCasePath } from '../../components/frame/links.js'
import { REDUCED_MOTION, clamp01, prefersReducedMotion } from './motion.js'

/** Each use case's line on its card. Names, slugs and order come from links.js (the footer's list). */
const LINES = {
  'business-communication': 'Walk people through a report or a plan, and keep every eye on the number you’re talking about.',
  'customer-support': 'Show a customer exactly where to click, or record the fix once and send it to everyone who asks.',
  'design-review': 'Mark up the live build against the design: spacing, copy and states, right where they’re off.',
  'product-onboarding': 'Guide new users through their first steps, with a spotlight on the one thing to do next.',
  'remote-work': 'Swap a meeting for a two-minute recording, with your marks on the page and your face in the corner.',
  'e-learning': 'Teach on the page itself. Point with the laser, highlight the key term, and record the lesson as you give it.',
  'screen-recording': 'Record the tab with your camera, your voice and your marks in one video. It saves to your device.',
  'project-management': 'Review the board with your team and leave each comment on the card it’s about.',
  'sales-demos': 'Zoom in on the value during the call, then send the recording as a link afterwards.',
  'bug-reporting-and-qa': 'Box the bug, number the steps, and attach a screenshot nobody has to decode.',
  'client-feedback': 'Collect feedback on the live page, numbered and in place, instead of a PDF of screenshots.',
  'presentations-and-webinars': 'Steer the room while you share: spotlight, laser, a timer, and a blank screen when you need it.',
  'how-to-guides-and-docs': 'Make clean, numbered screenshots for your docs and help pages in a few clicks.',
}

const CARDS = USE_CASES.map(({ slug, label }, i) => ({
  slug,
  label,
  number: String(i + 1).padStart(2, '0'),
  line: LINES[slug],
}))
const TOTAL = String(CARDS.length).padStart(2, '0')

const PIN_MIN_WIDTH = 1024
const PIN_MIN_HEIGHT = 720
/** Pixels the row moves per pixel scrolled while pinned. */
const ROW_PER_SCROLL = 1.6
/** Extra scroll after the last card lands, as a share of the window's height, before the section leaves. */
const SETTLE = 0.22

/**
 * Pinned on windows 1024 × 720 and larger, unless the visitor prefers reduced
 * motion; free (a swipeable row) otherwise. `still`: reduced motion.
 */
function pickLayout() {
  const still = prefersReducedMotion()
  const pinned = !still && document.documentElement.clientWidth >= PIN_MIN_WIDTH && window.innerHeight >= PIN_MIN_HEIGHT
  return { pinned, still }
}

/** Where the free row's scroll position puts each card at its start (cards snap there). */
function snapPositions(track, cards) {
  const padLeft = parseFloat(getComputedStyle(track).paddingLeft) || 0
  return cards.map((card) => card.offsetLeft - padLeft)
}

function UseCaseCard({ card, drawn, scene, cardRef }) {
  return (
    <Link ref={cardRef} to={useCasePath(card.slug)} className={drawn ? 'uc-card is-drawn' : 'uc-card'}>
      <div className="uc-scene" dangerouslySetInnerHTML={scene ? { __html: scene } : undefined} />
      <div className="uc-body">
        <div className="uc-head">
          <span className="uc-num" aria-hidden="true">
            {card.number}
          </span>
          <h3 className="uc-title">{card.label}</h3>
        </div>
        <p className="uc-text">{card.line}</p>
        <span className="uc-go">
          Explore
          <ArrowRight aria-hidden="true" />
        </span>
      </div>
    </Link>
  )
}

/**
 * "What will you use it for?": thirteen use case cards in a row, each linking
 * to its page, then an end card.
 *
 * Pinned (see pickLayout): the stage sticks and scrolling down moves the row
 * left; the section is as tall as the row needs, so the last card lands in
 * the middle. The card nearest the middle is full size, the others shrink up
 * to 4% and dim. "Skip use cases" (shown on focus) jumps past it, and tabbing
 * to a card scrolls the page to it. Free: a native horizontal scroller with
 * scroll snap; nothing is pinned and scrolling is never taken over.
 *
 * Each card's marks draw in once it's in view (drawn from the start with
 * reduced motion). The bar under the row (RailProgress) shows the card
 * nearest the middle, a progress line, and previous/next buttons.
 */
export default function UseCaseRail() {
  const [layout, setLayout] = useState(pickLayout)
  const [index, setIndex] = useState(0)
  const [drawn, setDrawn] = useState(0)
  // The cards' scenes (use-case-scenes.js), by slug, once loaded.
  const [scenes, setScenes] = useState(null)
  const sectionRef = useRef(null)
  const trackRef = useRef(null)
  const meterRef = useRef(null)
  const cardRefs = useRef([])
  const geometryRef = useRef({ travel: 0, dist: 0, pad: 0 })
  const cardRefSetters = useMemo(
    () =>
      CARDS.map((_, i) => (element) => {
        cardRefs.current[i] = element
      }),
    [],
  )
  const { pinned, still } = layout

  // The scenes (and their photos) load once the section is within a screen of the window.
  useEffect(() => {
    let live = true
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        observer.disconnect()
        import('./use-case-scenes.js')
          .then(({ SCENES }) => {
            if (live) setScenes(SCENES)
          })
          // A chunk that can't load (a deploy replaced it) leaves the cards without pictures; they still work.
          .catch((error) => console.warn('Capann: use case scenes did not load', error))
      },
      { rootMargin: '100% 0px' },
    )
    observer.observe(sectionRef.current)
    return () => {
      live = false
      observer.disconnect()
    }
  }, [])

  // Sizes the section, then follows scrolling. A layout effect, so the pinned
  // section has its full height before the first paint (and before an arrival
  // at /#pricing scrolls past it).
  useLayoutEffect(() => {
    const section = sectionRef.current
    const track = trackRef.current
    const cards = cardRefs.current
    const geometry = geometryRef.current
    let centres = []
    let widths = []
    let snaps = []
    let frame = 0
    let resizeTimer = 0
    let shown = -1
    let drawnBits = 0

    function measure() {
      const view = window.innerHeight
      section.style.setProperty('--vh', `${view > 1400 ? 900 : view}px`)
      geometry.pad = parseFloat(getComputedStyle(section).paddingTop) || 0
      if (pinned) {
        geometry.travel = Math.max(0, track.offsetWidth - section.clientWidth)
        geometry.dist = geometry.travel / ROW_PER_SCROLL
        section.style.height = `${Math.round(geometry.pad + view + geometry.dist + view * SETTLE)}px`
      } else {
        geometry.travel = 0
        geometry.dist = 0
        section.style.height = ''
        track.style.transform = ''
      }
      centres = cards.map((card) => card.offsetLeft + card.offsetWidth / 2)
      widths = cards.map((card) => card.offsetWidth)
      snaps = snapPositions(track, cards)
      update()
    }

    function update() {
      frame = 0
      const view = window.innerHeight
      const box = track.getBoundingClientRect()
      const inView = box.top < view * 0.8 && box.bottom > view * 0.2
      let shift
      let middle
      let progress
      let scrollable = 0
      if (pinned) {
        const top = section.getBoundingClientRect().top
        progress = geometry.dist ? clamp01(-(top + geometry.pad) / geometry.dist) : 0
        shift = progress * geometry.travel
        middle = section.clientWidth / 2
        track.style.transform = `translate3d(${(-shift).toFixed(1)}px,0,0)`
      } else {
        scrollable = track.scrollWidth - track.clientWidth
        shift = track.scrollLeft
        middle = track.clientWidth / 2
        progress = scrollable > 0 ? shift / scrollable : 0
      }

      let best = 0
      let bestOffset = Infinity
      let bits = 0
      cards.forEach((card, i) => {
        const centre = centres[i] - shift
        const width = widths[i]
        const offset = Math.abs((centre - middle) / width)
        if (pinned) {
          card.style.setProperty('--s', (1 - 0.04 * Math.min(offset, 1)).toFixed(4))
          card.style.setProperty('--dim', Math.min(offset, 1).toFixed(3))
        } else {
          card.style.removeProperty('--s')
          card.style.removeProperty('--dim')
        }
        if (pinned && offset < bestOffset) {
          bestOffset = offset
          best = i
        }
        // Free, several cards can show at once: the current one is the last that reached the row's
        // start (where cards snap), and the last card once the row can't scroll any further.
        if (!pinned && snaps[i] <= shift + 2) best = i
        const visible = centre - width / 2 < middle * 2 - width * 0.3 && centre + width / 2 > width * 0.3
        if (inView && (offset < 0.62 || (!pinned && visible))) bits |= 1 << i
      })

      if (!pinned && shift >= scrollable - 2) best = cards.length - 1
      meterRef.current.style.setProperty('--p', Math.max(0.04, progress).toFixed(3))
      if ((drawnBits | bits) !== drawnBits) {
        drawnBits |= bits
        setDrawn((current) => current | drawnBits)
      }
      if (best !== shown) {
        shown = best
        setIndex(best)
      }
    }

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    // A new size can change the mode (the effect then runs again) or only the sizes.
    const recheck = () => {
      const next = pickLayout()
      if (next.pinned !== pinned || next.still !== still) setLayout(next)
      else measure()
    }
    const onResize = () => {
      clearTimeout(resizeTimer)
      resizeTimer = setTimeout(recheck, 120)
    }
    const motion = window.matchMedia(REDUCED_MOTION)

    measure()
    window.addEventListener('scroll', schedule, { passive: true })
    track.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', onResize)
    motion.addEventListener('change', recheck)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(resizeTimer)
      window.removeEventListener('scroll', schedule)
      track.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', onResize)
      motion.removeEventListener('change', recheck)
    }
  }, [pinned, still])

  /** Pinned: scrolls the page so card `target` is in the middle. */
  function goTo(target, instant = false) {
    const cards = cardRefs.current
    const card = cards[Math.max(0, Math.min(cards.length - 1, target))]
    const section = sectionRef.current
    const { travel, dist, pad } = geometryRef.current
    const x = card.offsetLeft + card.offsetWidth / 2 - section.clientWidth / 2
    const share = travel ? clamp01(x / travel) : 0
    const top = window.scrollY + section.getBoundingClientRect().top + pad + share * dist
    window.scrollTo({ top: Math.round(top), behavior: instant || prefersReducedMotion() ? 'instant' : 'smooth' })
  }

  /** Previous (-1) or next (1): the next card along when pinned; free, the row's next snap position that way. */
  function step(direction) {
    if (pinned) {
      goTo(index + direction)
      return
    }
    const track = trackRef.current
    const snaps = snapPositions(track, cardRefs.current)
    const x = track.scrollLeft
    const left = direction > 0 ? snaps.find((snap) => snap > x + 2) ?? track.scrollWidth : snaps.findLast((snap) => snap < x - 2) ?? 0
    track.scrollTo({ left, behavior: prefersReducedMotion() ? 'instant' : 'smooth' })
  }

  // Pinned, a card reached with Tab may be off to the side: move the page so it's in the middle.
  function onTrackFocus(event) {
    if (!pinned) return
    const item = event.target.closest('.uc-card, .uc-end')
    if (!item) return
    const i = cardRefs.current.indexOf(item)
    goTo(i < 0 ? CARDS.length - 1 : i, true)
  }

  const first = index === 0
  const last = index === CARDS.length - 1
  const classes = ['uc', pinned ? 'uc--jack' : 'uc--free', still && 'uc--still'].filter(Boolean).join(' ')

  return (
    <section ref={sectionRef} id="use-cases" className={classes} aria-labelledby="uc-h">
      <a className="uc-skip" href="#premium">
        Skip use cases
      </a>
      <div className="uc-stage">
        {!pinned && (
          <div className="uc-top cp-col">
            <h2 className="type-section-heading" id="uc-h">
              What will you use it for?
            </h2>
            <p className="uc-lead">Thirteen jobs where pointing beats explaining. Swipe to see Capann at work in each one.</p>
          </div>
        )}
        <div className="uc-track" ref={trackRef} onFocus={onTrackFocus}>
          {pinned && (
            <div className="uc-intro">
              <h2 className="type-section-heading" id="uc-h">
                What will you use it for?
              </h2>
              <p className="uc-lead">Thirteen jobs where pointing beats explaining. Keep scrolling to see Capann at work in each one.</p>
              <p className="uc-hint">
                <ArrowRight aria-hidden="true" />
                Scroll to move along
              </p>
            </div>
          )}
          {CARDS.map((card, i) => (
            <UseCaseCard
              key={card.slug}
              card={card}
              drawn={still || (drawn & (1 << i)) !== 0}
              scene={scenes?.[card.slug]}
              cardRef={cardRefSetters[i]}
            />
          ))}
          <div className="uc-end">
            <p className="uc-end__t">Your job isn’t here?</p>
            <p className="uc-end__d">Capann works on any page you can open in Chrome.</p>
            <TextLink to={TRY_IT_PATH}>See it on a sample page</TextLink>
          </div>
        </div>
        <div className="uc-bar">
          <p className="uc-count" aria-hidden="true">
            {CARDS[index].number}
            <span> / {TOTAL}</span>
          </p>
          <p className="uc-name" aria-hidden="true">
            {CARDS[index].label}
          </p>
          <div className="uc-meter" ref={meterRef} aria-hidden="true" />
          <div className="uc-arrows">
            <IconButton
              label="Previous use case"
              icon={CaretLeft}
              aria-disabled={first}
              onClick={() => {
                if (!first) step(-1)
              }}
            />
            <IconButton
              label="Next use case"
              icon={CaretRight}
              aria-disabled={last}
              onClick={() => {
                if (!last) step(1)
              }}
            />
          </div>
        </div>
      </div>
    </section>
  )
}
