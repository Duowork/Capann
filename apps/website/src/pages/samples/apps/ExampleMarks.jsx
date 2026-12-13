import { useEffect, useMemo, useRef, useState } from 'react'

// Example marks: drawings laid over a sample to show what Capann marks look
// like (Phase 6's design-source/ExampleMarks.dc.html). They are the page's own
// drawings, not Capann's. Each mark is placed on an element of the sample,
// measured inside the sample host (`data-sample-host`), and measured again
// whenever the sample changes size or state.

const RED = '#EF4444'
const BLACK = '#0A0A0C'
const YELLOW = '#FACC15'
const GREEN = '#22C55E'
const WHITE = '#FFFFFF'

const SPECS = {
  nw: [
    { id: 'approval', type: 'ellipse', color: YELLOW, selector: '.nw-metric:nth-child(2)', pad: 14, note: 'Up from 74%. Ship it?', at: 'below' },
    { id: 'total', type: 'arrow', color: BLACK, selector: '.nw-total', note: 'Can the total sit next to Pay?' },
    { id: 'card', type: 'rect', color: RED, selector: '.nw-shop > div:nth-child(2)', pad: 8, note: 'Enter the new card, then press Pay', at: 'right' },
    { id: 'pay', type: 'ellipse', color: GREEN, selector: '.nw-pay', pad: 10, note: 'Make Pay stand out more?', at: 'belowRight' },
    { id: 'title', type: 'underline', color: WHITE, selector: '.nw-h1' },
  ],
  fm: [
    { id: 'step1', type: 'ellipse', color: RED, selector: '.fm-steps li:nth-child(1) .fm-step', pad: 10, note: 'Start with step 1', at: 'above' },
    { id: 'steps', type: 'rect', color: BLACK, selector: '.fm-steps', pad: 12, note: 'Make the steps clickable', at: 'right' },
    { id: 'title', type: 'note', selector: '.fm-title', note: 'Client: can this fit on one line?', at: 'right' },
    { id: 'idea', type: 'loop', color: GREEN, selector: '.fm-title', note: 'Key idea' },
    { id: 'highlight', type: 'highlight', color: YELLOW, selector: '.fm-intro' },
    { id: 'white', type: 'ellipse', color: WHITE, selector: '.fm-step.is-open .fm-num', pad: -3 },
  ],
  lg: [
    { id: 'code', type: 'ellipse', color: RED, selector: '.lg-banner__m code:nth-of-type(2)', pad: 10, note: 'Which field is wrong?', at: 'below' },
    { id: 'field', type: 'arrow', color: WHITE, selector: '#lg-exp', from: '.lg-banner', note: 'It’s the expiry date' },
    { id: 'highlight', type: 'highlight', color: YELLOW, selector: '.lg-diag dd:nth-of-type(3)' },
    { id: 'diag', type: 'rect', color: GREEN, selector: '.lg-diag', pad: 10, note: 'Paste this into the ticket', at: 'left' },
    { id: 'check', type: 'ellipse', color: BLACK, selector: '.lg-check input', pad: 4 },
  ],
}

/** "Show me": the marks that answer each sample's challenge. */
const ANSWERS = { nw: ['total'], fm: ['steps'], lg: ['code', 'field'] }

// The attributes whose changes can move what the marks point at.
const WATCHED = ['class', 'open', 'aria-pressed', 'aria-current']

const round = (value) => Math.round(value * 10) / 10

/** `sample`: nw, fm or lg. `mode`: all, or answer (only the challenge's answer). */
export default function ExampleMarks({ sample, mode }) {
  const rootRef = useRef(null)
  const [layout, setLayout] = useState(null)
  const specs = useMemo(() => SPECS[sample].filter(({ id }) => mode === 'all' || ANSWERS[sample].includes(id)), [sample, mode])

  useEffect(() => {
    const root = rootRef.current
    const host = root.closest('[data-sample-host]')
    let tries = 0
    let retry = 0
    let debounce = 0
    let live = true

    function measure() {
      if (!live) return
      // Measured in the host's own pixels, so a scale on the way (the frame growing into
      // the maximized view) doesn't move the marks.
      const origin = host.getBoundingClientRect()
      const scaleX = origin.width / host.offsetWidth || 1
      const scaleY = origin.height / host.offsetHeight || 1
      let missing = false
      const boxes = specs.map((spec) => {
        const element = host.querySelector(spec.selector)
        if (!element) {
          missing = true
          return null
        }
        const rect = element.getBoundingClientRect()
        if (!rect.width && !rect.height) return null
        const box = {
          x: (rect.left - origin.left) / scaleX,
          y: (rect.top - origin.top) / scaleY,
          w: rect.width / scaleX,
          h: rect.height / scaleY,
        }
        if (spec.type === 'highlight') box.h = Math.min(box.h, parseFloat(getComputedStyle(element).lineHeight) || 24)
        if (spec.from) {
          const from = host.querySelector(spec.from)?.getBoundingClientRect()
          if (from) {
            box.fx = Math.min((from.left - origin.left) / scaleX + 300, (from.right - origin.left) / scaleX - 40)
            box.fy = (from.bottom - origin.top) / scaleY - 6
          }
        }
        return box
      })
      // A sample's view can still be loading what a mark points at: try again for a while.
      if (missing && tries++ < 25) {
        retry = setTimeout(measure, 250)
        return
      }
      setLayout({ specs, boxes, width: host.clientWidth, height: host.scrollHeight })
    }

    function schedule() {
      clearTimeout(debounce)
      debounce = setTimeout(measure, 60)
    }

    const frame = requestAnimationFrame(measure)
    const resizes = new ResizeObserver(schedule)
    resizes.observe(host)
    const changes = new MutationObserver((records) => {
      if (records.some(({ target }) => !root.contains(target))) schedule()
    })
    changes.observe(host, { subtree: true, childList: true, attributes: true, attributeFilter: WATCHED })
    document.fonts?.ready.then(schedule)

    return () => {
      live = false
      cancelAnimationFrame(frame)
      clearTimeout(retry)
      clearTimeout(debounce)
      resizes.disconnect()
      changes.disconnect()
    }
  }, [specs])

  // A layout measured for other marks (another sample, or Show me) waits for its own measurement.
  const current = layout?.specs === specs ? layout : null
  const { marks, notes } = useMemo(() => draw(specs, current), [specs, current])

  return (
    <div ref={rootRef} className="pg-ex-layer" aria-hidden="true">
      {current && (
        <svg width={current.width} height={current.height} viewBox={`0 0 ${current.width} ${current.height}`}>
          {marks.map((mark, index) => (
            <path
              key={index}
              d={mark.d}
              fill="none"
              stroke={mark.color}
              strokeWidth={mark.width}
              strokeOpacity={mark.opacity}
              strokeLinecap={mark.cap}
              strokeLinejoin="round"
            />
          ))}
        </svg>
      )}
      {notes.map((note) => (
        <div key={note.text} className="pg-ex-note" style={{ left: note.left, top: note.top, maxWidth: note.maxWidth }}>
          <span className="pg-ex-note__dot" style={{ background: note.color }} />
          {note.text}
        </div>
      ))}
    </div>
  )
}

/** The marks' paths and the notes' places, from the measured boxes (the design's drawing, unchanged). */
function draw(specs, layout) {
  const marks = []
  const notes = []
  if (!layout) return { marks, notes }
  const { boxes, width: W, height: H } = layout

  function ellipse(b, pad, seed) {
    const cx = b.x + b.w / 2
    const cy = b.y + b.h / 2
    const rx = b.w / 2 + pad + 6
    const ry = b.h / 2 + pad
    const points = []
    for (let a = -20; a <= 370; a += 10) {
      const t = (a * Math.PI) / 180
      const k = 1 + 0.035 * Math.sin(3 * t + seed) + (a > 340 ? 0.06 : 0)
      points.push(`${round(cx + rx * k * Math.cos(t))} ${round(cy + ry * k * Math.sin(t))}`)
    }
    return `M${points.join(' L')}`
  }
  function box(b, pad) {
    const x = b.x - pad
    const y = b.y - pad
    const w = b.w + 2 * pad
    const h = b.h + 2 * pad
    return `M${round(x + 2)} ${round(y)} L${round(x + w)} ${round(y + 2)} L${round(x + w - 1)} ${round(y + h)} L${round(x)} ${round(y + h - 1)} Z`
  }
  function arrow(x1, y1, x2, y2) {
    const mx = (x1 + x2) / 2 + (y2 - y1) * 0.25
    const my = (y1 + y2) / 2 - (x2 - x1) * 0.25
    const angle = Math.atan2(y2 - my, x2 - mx)
    const L = 14
    const h1 = [x2 - L * Math.cos(angle - 0.5), y2 - L * Math.sin(angle - 0.5)]
    const h2 = [x2 - L * Math.cos(angle + 0.5), y2 - L * Math.sin(angle + 0.5)]
    return `M${round(x1)} ${round(y1)} Q${round(mx)} ${round(my)} ${round(x2)} ${round(y2)} M${round(h1[0])} ${round(h1[1])} L${round(x2)} ${round(y2)} L${round(h2[0])} ${round(h2[1])}`
  }
  function note(text, x, y, color) {
    const maxWidth = Math.min(228, W - 16)
    notes.push({
      text,
      color: color || '#A78BFA',
      maxWidth,
      left: Math.round(Math.max(8, Math.min(x, W - maxWidth - 8))),
      top: Math.round(Math.max(8, Math.min(y, H - 44))),
    })
  }

  specs.forEach((spec, index) => {
    const b = boxes[index]
    if (!b) return
    const width = 3.5
    const color = spec.color
    if (spec.type === 'ellipse') marks.push({ d: ellipse(b, spec.pad, index), color, width, opacity: 1, cap: 'round' })
    if (spec.type === 'rect') marks.push({ d: box(b, spec.pad), color, width, opacity: 1, cap: 'round' })
    if (spec.type === 'underline') {
      marks.push({
        d: `M${round(b.x - 4)} ${round(b.y + b.h + 4)} Q${round(b.x + b.w / 2)} ${round(b.y + b.h + 9)} ${round(b.x + b.w + 6)} ${round(b.y + b.h + 2)}`,
        color,
        width,
        opacity: 1,
        cap: 'round',
      })
    }
    if (spec.type === 'highlight') {
      const y = b.y + b.h / 2
      marks.push({ d: `M${round(b.x - 2)} ${round(y)} L${round(b.x + Math.min(b.w, 560))} ${round(y)}`, color, width: b.h * 0.85, opacity: 0.4, cap: 'butt' })
    }
    if (spec.type === 'loop') {
      const lx = b.x + Math.min(b.w, 460) + 24
      const ly = b.y + b.h - 46
      marks.push({ d: `M${lx} ${ly + 30} c 30 -40 70 -30 60 0 c -10 30 -60 20 -40 -10 c 20 -30 80 -20 90 10`, color, width, opacity: 1, cap: 'round' })
      note(spec.note, lx + 100, ly - 4, color)
      return
    }
    if (spec.type === 'arrow') {
      let x2 = b.x - 6
      let y2 = b.y + b.h / 2
      let x1 = Math.max(10, x2 - 150)
      let y1 = y2 + 70
      if (b.fx !== undefined) {
        x1 = b.fx
        y1 = b.fy
        x2 = b.x + b.w * 0.6
        y2 = b.y - 6
      }
      marks.push({ d: arrow(x1, y1, x2, y2), color, width, opacity: 1, cap: 'round' })
      if (b.fx !== undefined) note(spec.note, x1 + 24, y1 + 70, color)
      else note(spec.note, x1 - 40, y1 + 8, color)
      return
    }
    if (!spec.note) return
    if (spec.at === 'below') note(spec.note, b.x, b.y + b.h + spec.pad + 10, color)
    else if (spec.at === 'above') note(spec.note, b.x + 130, b.y - spec.pad - 40, color)
    else if (spec.at === 'belowRight') note(spec.note, b.x + b.w - 160, b.y + b.h + spec.pad + 10, color)
    else if (spec.at === 'right') note(spec.note, b.x + b.w + (spec.pad || 0) + 16, b.y, color)
    else if (spec.at === 'left') note(spec.note, b.x - 250, b.y + 4, color)
  })
  return { marks, notes }
}
