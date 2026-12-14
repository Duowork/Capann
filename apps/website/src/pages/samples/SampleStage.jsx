import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { ArrowCounterClockwise, ArrowsInSimple, ArrowsOutSimple, Bug, ChalkboardTeacher, ChatCircleText, Info, PencilSimple } from '@phosphor-icons/react'
import Tabs from '../../components/ui/Tabs.jsx'
import TextLink from '../../components/ui/TextLink.jsx'
import { Keys } from '../../components/ui/Content.jsx'
import { QuietControl } from '../../components/ui/IconButton.jsx'
import { getCapannLink } from '../../components/frame/links.js'
import { useShortcutKeys } from '../../platform.js'
import { prefersReducedMotion } from '../landing/motion.js'
import Northwind from './apps/Northwind.jsx'
import Forma from './apps/Forma.jsx'
import Ledgerly from './apps/Ledgerly.jsx'
import ExampleMarks from './apps/ExampleMarks.jsx'

const SAMPLES = [
  {
    id: 'feedback',
    label: 'Feedback',
    icon: ChatCircleText,
    line: 'A product dashboard in review. Flag what needs work.',
    name: 'Northwind',
    marks: 'nw',
    App: Northwind,
    challenge: 'The total and the Pay button are far apart. Point it out.',
  },
  {
    id: 'teaching',
    label: 'Teaching',
    icon: ChalkboardTeacher,
    line: 'A lesson to walk through. Point out the details that matter.',
    name: 'Forma',
    marks: 'fm',
    App: Forma,
    challenge: 'The steps are buttons but don’t look like it. Circle them.',
  },
  {
    id: 'bug',
    label: 'Bug report',
    icon: Bug,
    line: 'A form that fails. Show exactly where it breaks.',
    name: 'Ledgerly',
    marks: 'lg',
    App: Ledgerly,
    challenge: 'The error doesn’t say which field broke. Show which one.',
  },
]

const RESET_MESSAGE = 'The sample is back to its starting state.'
// Matches --duration-slow, plus a margin for a transitionend that never comes.
const FLIP_FALLBACK_MS = 400

/**
 * The sample bar (tabs, Example marks, Reset, Maximize), Things to try, the
 * hint bar and the sample frame, which Maximize opens over the whole window.
 * `capann`: 'checking', 'detected' or 'missing' (useCapannStatus).
 */
export default function SampleStage({ capann }) {
  const { pathname } = useLocation()
  const openKeys = useShortcutKeys(['Alt', 'Shift', 'S'])
  const [selected, setSelected] = useState(SAMPLES[0].id)
  // null follows Capann: example marks on when it isn't installed, off when it is.
  const [examples, setExamples] = useState(null)
  const [answer, setAnswer] = useState(false)
  const [resets, setResets] = useState(0)
  const [maximized, setMaximized] = useState(false)
  // 'is-entering' / 'is-leaving' while the frame grows or shrinks (the top row fades meanwhile).
  const [phase, setPhase] = useState('')
  const [slotHeight, setSlotHeight] = useState(null)

  const slotRef = useRef(null)
  const stageRef = useRef(null)
  const frameRef = useRef(null)
  const maximizeRef = useRef(null)
  const minimizeRef = useRef(null)
  const flipFrom = useRef(null)
  const returnFocus = useRef(false)

  const sample = SAMPLES.find(({ id }) => id === selected)
  const { App } = sample
  const missing = capann === 'missing'
  const allMarks = examples === null ? missing : examples
  const showMarks = allMarks || answer
  const capannLink = getCapannLink(pathname)

  function select(id) {
    setSelected(id)
    setAnswer(false)
  }

  function reset() {
    setResets((count) => count + 1)
    if (frameRef.current) frameRef.current.scrollTop = 0
  }

  function openMaximized() {
    if (maximized) return
    flipFrom.current = prefersReducedMotion() ? null : frameRef.current.getBoundingClientRect()
    setSlotHeight(slotRef.current.offsetHeight)
    setPhase(flipFrom.current ? 'is-entering' : '')
    setMaximized(true)
  }

  function closeMaximized() {
    if (!maximized) return
    const frame = frameRef.current
    const finish = () => {
      frame.style.transition = ''
      frame.style.transform = ''
      frame.style.transformOrigin = ''
      frame.scrollTop = 0
      returnFocus.current = true
      setMaximized(false)
      setPhase('')
      setSlotHeight(null)
    }
    if (prefersReducedMotion()) {
      finish()
      return
    }
    // Shrink back to the frame's place on the page (the slot keeps its height meanwhile).
    const from = frame.getBoundingClientRect()
    const to = slotRef.current.getBoundingClientRect()
    setPhase('is-leaving')
    frame.style.transformOrigin = '0 0'
    frame.style.transition = 'transform var(--duration-slow) var(--ease-out)'
    frame.style.transform = `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width}, ${to.height / from.height})`
    let done = false
    const end = () => {
      if (done) return
      done = true
      frame.removeEventListener('transitionend', end)
      finish()
    }
    frame.addEventListener('transitionend', end)
    setTimeout(end, FLIP_FALLBACK_MS)
  }

  // Opened: grow the frame from its place on the page (FLIP), focus Minimize.
  useLayoutEffect(() => {
    if (!maximized) {
      if (returnFocus.current) {
        returnFocus.current = false
        maximizeRef.current?.focus({ preventScroll: true })
      }
      return undefined
    }
    minimizeRef.current?.focus({ preventScroll: true })
    const from = flipFrom.current
    flipFrom.current = null
    if (!from) return undefined
    const frame = frameRef.current
    const to = frame.getBoundingClientRect()
    frame.style.transition = 'none'
    frame.style.transformOrigin = '0 0'
    frame.style.transform = `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`
    frame.getBoundingClientRect()
    frame.style.transition = 'transform var(--duration-slow) var(--ease-out)'
    frame.style.transform = ''
    let done = false
    const end = () => {
      if (done) return
      done = true
      frame.removeEventListener('transitionend', end)
      frame.style.transition = ''
      frame.style.transformOrigin = ''
      setPhase('')
    }
    frame.addEventListener('transitionend', end)
    const timer = setTimeout(end, FLIP_FALLBACK_MS)
    return () => {
      clearTimeout(timer)
      frame.removeEventListener('transitionend', end)
    }
  }, [maximized])

  // While maximized the page behind can't be scrolled or reached. Capann's own
  // elements sit on <html>, outside <body>, so its panel keeps working.
  useEffect(() => {
    if (!maximized) return undefined
    const restoreInert = inertOutside(stageRef.current)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      restoreInert()
      document.body.style.overflow = overflow
    }
  }, [maximized])

  // Escape minimizes, but only from inside the view: an Escape aimed at Capann
  // (stop drawing) comes from Capann's panel, outside it.
  function onStageKeyDown(event) {
    if (!maximized || event.key !== 'Escape' || event.defaultPrevented) return
    event.preventDefault()
    closeMaximized()
  }

  const exampleToggle = (className) => (
    <QuietControl
      icon={PencilSimple}
      label="Example marks"
      aria-pressed={allMarks}
      className={`pg-ex ${className}`.trim()}
      onClick={() => {
        setExamples(!allMarks)
        setAnswer(false)
      }}
    />
  )
  const resetButton = <QuietControl icon={ArrowCounterClockwise} label="Reset" className="pg-keep" onClick={reset} />

  return (
    <>
      <div className="pg-top">
        <Tabs label="Sample pages" idPrefix="pg" tabs={SAMPLES} selected={selected} onSelect={select} />
        <div className="pg-tools">
          {exampleToggle('')}
          {resetButton}
          <QuietControl ref={maximizeRef} icon={ArrowsOutSimple} label="Maximize" className="pg-max-btn" onClick={openMaximized} />
        </div>
        <p className="pg-desc">{sample.line}</p>
        <p className="cp-sr" role="status">
          {resets > 0 && `${RESET_MESSAGE}${resets % 2 ? '' : ' '}`}
        </p>
      </div>

      <h2 className="cp-sr">Things to try</h2>
      <ol className="pg-cols pg-cols--compact">
        <li>
          <span className="pg-cols__num">1</span>
          <span className="pg-cols__title">Spot the flaw</span>
          <span className="pg-cols__text">
            {sample.challenge}{' '}
            <button
              className="pg-showme"
              type="button"
              aria-pressed={answer}
              onClick={() => {
                // The answer shows on its own; hiding it leaves Example marks as they were.
                if (!answer) setExamples(false)
                setAnswer(!answer)
              }}
            >
              {answer ? 'Hide the answer' : 'Show me'}
            </button>
          </span>
        </li>
        <li>
          <span className="pg-cols__num">2</span>
          <span className="pg-cols__title">Point it out</span>
          <span className="pg-cols__text">Circle it, draw an arrow, or use the laser pointer.</span>
        </li>
        <li>
          <span className="pg-cols__num">3</span>
          <span className="pg-cols__title">Show, don’t tell</span>
          <span className="pg-cols__text">Record a short walkthrough of your marks, or take a screenshot.</span>
        </li>
      </ol>

      <div className="pg-hint">
        <span className="pg-tag">
          <Info aria-hidden="true" />
          Sample · <b>{sample.name}</b> · made up
        </span>
        <span className="pg-hint__do">
          {capann === 'detected' && !allMarks && (
            <>
              Capann is ready. Press <Keys keys={openKeys} size="inline" />, then draw on the sample.
            </>
          )}
          {capann === 'detected' && allMarks && 'These are example marks. Turn them off to draw your own.'}
          {missing && (
            <>
              {allMarks && 'Showing example marks. '}
              <TextLink {...capannLink}>Install Capann</TextLink> to draw your own.
            </>
          )}
        </span>
      </div>

      <div
        ref={slotRef}
        className="pg-slot"
        role="tabpanel"
        id={`pg-panel-${sample.id}`}
        aria-labelledby={`pg-tab-${sample.id}`}
        style={slotHeight ? { height: slotHeight } : undefined}
      >
        <div
          ref={stageRef}
          className={maximized ? `pg-max ${phase}`.trim() : 'pg-stage'}
          role={maximized ? 'dialog' : undefined}
          aria-modal={maximized || undefined}
          aria-label={maximized ? `${sample.label} sample, maximized` : undefined}
          tabIndex={maximized ? -1 : undefined}
          onKeyDown={onStageKeyDown}
        >
          {maximized && (
            <div className="pg-max__top">
              <span className="pg-max__name">{sample.label}</span>
              <span className="pg-max__hint">
                {capann === 'detected' && !allMarks && (
                  <>
                    Press <Keys keys={openKeys} size="inline" /> to draw
                  </>
                )}
                {capann === 'detected' && allMarks && 'Example marks on'}
                {missing && (
                  <>
                    {allMarks && 'Example marks · '}
                    <TextLink {...capannLink}>Install Capann</TextLink> to draw
                  </>
                )}
              </span>
              <div className="pg-max__tools">
                {exampleToggle('pg-ex--max')}
                {resetButton}
                <QuietControl ref={minimizeRef} icon={ArrowsInSimple} label="Minimize" className="pg-min-btn" onClick={closeMaximized} />
              </div>
            </div>
          )}
          <div
            ref={frameRef}
            className={`pg-frame ${maximized ? 'pg-frame--max' : ''}`.trim()}
            role="region"
            tabIndex={0}
            aria-label={`Sample page: ${sample.name}. Mark it up with Capann.`}
          >
            <div className="pg-sample" data-sample-host="">
              <App key={`${sample.id}-${resets}`} />
              {showMarks && <ExampleMarks sample={sample.marks} mode={allMarks ? 'all' : 'answer'} />}
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

/** Makes everything outside `element` inert (up to <body>); returns the undo. */
function inertOutside(element) {
  const changed = []
  for (let node = element; node && node !== document.body; node = node.parentElement) {
    for (const sibling of node.parentElement?.children ?? []) {
      if (sibling === node || sibling.inert) continue
      sibling.inert = true
      changed.push(sibling)
    }
  }
  return () => changed.forEach((sibling) => (sibling.inert = false))
}
