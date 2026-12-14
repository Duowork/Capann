import { useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from './motion.js'

/**
 * One large paragraph, marked the way Capann marks a page: "circle the problem"
 * circled, "point at the detail" underlined with the laser landing on it, and
 * "record" in corner brackets. The marks draw in once, when 60% of the
 * paragraph is in view, and never move again. With reduced motion they are
 * drawn from the start.
 */
export default function Statement() {
  const ref = useRef(null)
  const [drawn, setDrawn] = useState(prefersReducedMotion)

  useEffect(() => {
    if (drawn) return undefined
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setDrawn(true)
      },
      { threshold: 0.6 },
    )
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [drawn])

  return (
    <section className="cp-section" aria-label="What Capann does">
      <div className="cp-col">
        <p ref={ref} className={drawn ? 'type-statement lp-statement is-drawn' : 'type-statement lp-statement'}>
          A screenshot can’t point, and a paragraph can’t show.
          <br className="lp-br-sm" /> With Capann you{' '}
          <span className="lp-mark lp-mark--circle">
            circle the problem
            <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
              <path
                className="lp-ink"
                d="M58 3 C 30 1, 4 7, 3 20 C 2 33, 40 39, 70 37 C 94 35, 99 24, 96 14 C 92 4, 70 2, 44 5"
              />
            </svg>
          </span>
          ,{' '}
          <span className="lp-mark lp-mark--point">
            point at the detail
            <svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
              <path className="lp-ink" d="M1 6 C 30 3, 70 8, 99 4" />
            </svg>
            <span className="lp-laser" aria-hidden="true" />
          </span>
          , and{' '}
          <span className="lp-mark lp-mark--frame">
            record
            <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
              <path
                className="lp-ink"
                d="M3 15 C 2.5 10, 2.6 6, 3.4 3 C 8 2.4, 13 2.6, 19 3.2 M81 2.6 C 87 2.4, 92 2.8, 96.8 3.4 C 97.4 7, 97.2 11, 96.6 15 M97 26 C 97.4 30, 97.2 34, 96.5 37.2 C 91 37.6, 86 37.4, 81.5 36.8 M18.5 37.4 C 13 37.6, 8 37.3, 3.2 36.6 C 2.7 33, 2.8 29, 3.3 25"
              />
            </svg>
          </span>{' '}
          the walkthrough on the page itself.
        </p>
      </div>
    </section>
  )
}
