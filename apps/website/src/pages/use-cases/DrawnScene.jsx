import { useEffect, useRef, useState } from 'react'

/** How much of a scene must be in view before its marks draw. */
const DRAW_AT = 0.35

/**
 * One use case scene (`ucp-draw`): its SVG inline, because the CSS draws its
 * marks (`uc-mk` strokes, `uc-fade` notes). The marks draw once, when 35% of
 * the scene is in view. They are finished from the start with reduced motion,
 * and without JS (`html:not(.js)`); both in use-case-page.css. The SVG is
 * aria-hidden: the hero's caption and the step's text carry its meaning.
 */
export default function DrawnScene({ svg, className }) {
  const ref = useRef(null)
  const [drawn, setDrawn] = useState(false)

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        setDrawn(true)
        observer.disconnect()
      },
      { threshold: DRAW_AT },
    )
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])

  return <div ref={ref} className={`${className} ucp-draw${drawn ? ' is-drawn' : ''}`} dangerouslySetInnerHTML={{ __html: svg }} />
}
