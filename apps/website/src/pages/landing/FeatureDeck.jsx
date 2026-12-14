import { useEffect, useRef, useState } from 'react'
import { CursorClick, ImageSquare, PencilSimple, ShareNetwork, VideoCamera } from '@phosphor-icons/react'
import TextLink from '../../components/ui/TextLink.jsx'
import FeatureScene from './FeatureScene.jsx'
import { clamp01, prefersReducedMotion } from './motion.js'
import annotationScene from './scenes/annotation.svg?raw'
import pointingScene from './scenes/pointing.svg?raw'
import screenshotsScene from './scenes/screenshots.svg?raw'
import recordingScene from './scenes/recording.svg?raw'
import sharingScene from './scenes/sharing.svg?raw'
import camPerson from './scenes/cam-person.jpg'

const PANELS = [
  {
    title: 'Annotation',
    icon: PencilSimple,
    scene: annotationScene,
    pairs: [
      ['Draw and write', 'Pencil, highlighter, arrows with four heads, boxes, circles, and text in four fonts.'],
      ['Comment in place', 'Comment bubbles that point at exactly what you mean.'],
      ['Tidy as you go', 'Select, move, resize, rotate, duplicate, erase, and undo.'],
      ['Marks that stay', 'Your marks survive tab switches and reloads until you clear them.'],
    ],
  },
  {
    title: 'Pointing',
    icon: CursorClick,
    scene: pointingScene,
    pairs: [
      ['Laser, spotlight, and zoom lens', 'Guide the eye without blocking the page. Clicks still go through.'],
      ['Timer and screen mask', 'Keep to time, and black out the page when you want the room’s attention.'],
    ],
  },
  {
    title: 'Screenshots',
    icon: ImageSquare,
    scene: screenshotsScene,
    pairs: [
      ['The whole tab', 'Save what’s on screen as a PNG, with your marks on it.'],
      ['Just the part that matters', 'Select an area, mark it up on a frozen copy, then copy or save it.'],
    ],
  },
  {
    title: 'Recording',
    icon: VideoCamera,
    // The camera bubble's face, served by Vite.
    scene: recordingScene.replace('/images/cam-person.jpg', camPerson),
    pairs: [
      ['Record the tab', 'With a camera bubble, your microphone, and the tab’s own audio.'],
      ['Draw while you record', 'Turn on Mark screen and your marks appear in the video. It saves to your device.'],
    ],
  },
  {
    // The deck only names Premium; the Premium panel further down explains it.
    title: 'Sharing',
    icon: ShareNetwork,
    scene: sharingScene,
    tall: true,
    premium: true,
    line: 'Links instead of files, marks that follow the page, and styled screenshots.',
  },
]

// Where the deck stacks: wide and tall enough for a whole 540px panel under the nav.
const DESK = '(min-width: 1024px) and (min-height: 720px)'

function FeaturePanel({ index, title, icon: Icon, scene, tall, premium, pairs, line, landed }) {
  const classes = ['lp-panel', premium && 'lp-panel--premium', landed && 'is-landed'].filter(Boolean).join(' ')
  return (
    <article className={classes}>
      <div>
        <div className="lp-panel__top">
          <span className="lp-panel__num">{index + 1}</span>
          <h3 className="lp-panel__title">{title}</h3>
          <Icon aria-hidden="true" />
          <span className={premium ? 'lp-tier lp-tier--premium' : 'lp-tier'}>{premium ? 'Premium' : 'Free'}</span>
        </div>
        {pairs ? (
          <dl className="lp-pairs">
            {pairs.map(([term, detail]) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{detail}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <>
            <p className="lp-panel__one">{line}</p>
            <TextLink href="#premium" className="lp-panel__more">
              See Premium
            </TextLink>
          </>
        )}
      </div>
      <FeatureScene svg={scene} tall={tall} />
    </article>
  )
}

/**
 * "Free to annotate and record. Premium to share.": five flat panels that stack
 * like a deck as you scroll, at 1024px wide and 720px tall or more. Each panel
 * is sticky 14px lower than the last; as the next one slides over, the one
 * under it gets `--p` from 0 to 1, which shrinks it to 0.94 and dims it. When a
 * panel lands on top, the laser points at its first feature once. Below that
 * size, or with reduced motion, it's a plain column.
 */
export default function FeatureDeck() {
  const deckRef = useRef(null)
  // Which panels have landed on top (bit per panel); each points only once.
  const [landed, setLanded] = useState(0)

  useEffect(() => {
    const panels = [...deckRef.current.children]
    const desk = window.matchMedia(DESK)
    let landedNow = 0
    let frame = 0
    const update = () => {
      frame = 0
      const stack = desk.matches && !prefersReducedMotion()
      panels.forEach((panel, index) => {
        let covered = 0
        const top = panel.getBoundingClientRect().top
        if (stack && index < panels.length - 1) {
          // The panel's own height: its scale (top-anchored) doesn't feed back.
          const height = panel.offsetHeight
          covered = clamp01((top + height - panels[index + 1].getBoundingClientRect().top) / height)
        }
        panel.style.setProperty('--p', covered.toFixed(3))
        const bit = 1 << index
        if (!stack || covered >= 0.05 || landedNow & bit) return
        // Landed: at its sticky position, still on screen.
        const stickyTop = parseFloat(getComputedStyle(panel).top)
        if (top > 0 && top <= stickyTop + 2) {
          landedNow |= bit
          setLanded(landedNow)
        }
      })
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [])

  return (
    <section id="features" className="cp-section" aria-labelledby="deck-h">
      <div className="cp-col">
        <h2 id="deck-h" className="type-section-heading lp-h2">
          Free to annotate and record. Premium to share.
        </h2>
        <div ref={deckRef} className="lp-deck">
          {PANELS.map((panel, index) => (
            <FeaturePanel key={panel.title} index={index} landed={Boolean(landed & (1 << index))} {...panel} />
          ))}
        </div>
      </div>
    </section>
  )
}
