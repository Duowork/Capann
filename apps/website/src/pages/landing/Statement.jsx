import { useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from './motion.js'

/**
 * One large paragraph, marked the way Capann marks a page: "circle the problem"
 * circled, "point at the detail" underlined, and "record" in corner brackets.
 * The marks draw in once, when 60% of the paragraph is in view, and never move
 * again. With reduced motion they are drawn from the start.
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
            {/* About the phrase's own proportions, so the round ends clear its first and last letters. */}
            <svg viewBox="0 0 330 40" preserveAspectRatio="none" aria-hidden="true">
              <path
                className="lp-ink"
                d="M120 3 C 70 1.5, 22 2, 10 9 C 2 14, 2 27, 10 32 C 22 38.8, 90 38.8, 170 38.4 C 250 38, 305 37.4, 318 31 C 328 26, 328 13, 318 8 C 300 2, 230 2.5, 160 3.5 C 135 4, 112 4.5, 98 6"
              />
            </svg>
          </span>
          ,{' '}
          <span className="lp-mark lp-mark--point">
            point at the detail
            <svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
              <path className="lp-ink" d="M1 6 C 30 3, 70 8, 99 4" />
            </svg>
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
