import { useEffect, useRef, useState } from 'react'
import { Play } from '@phosphor-icons/react'
import { ProductShot } from '../../components/ui/Content.jsx'

/**
 * A feature scene: an inline SVG (`scenes/*.svg`, kept as the design drew it)
 * whose CSS keyframes (`fx1-*` … `fx5-*` in landing.css) are paused on their
 * first frame, the finished picture. Hovering or focusing the frame plays the
 * 7-second loop; it's focusable, so a tap on a phone plays it too. When the
 * pointer or focus leaves, the scene rewinds to the finished picture, so it
 * never rests half drawn. Reduced motion: never animates, no hint.
 *
 * The SVG is added once it is near the screen, focused or pointed at (its frame
 * keeps the space meanwhile).
 */
export default function FeatureScene({ svg, tall = false }) {
  const ref = useRef(null)
  const [near, setNear] = useState(false)

  useEffect(() => {
    const scene = ref.current
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        setNear(true)
        observer.disconnect()
      },
      { rootMargin: '100% 0px' },
    )
    observer.observe(scene)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const scene = ref.current
    let timer = 0
    const rewind = () => {
      if (scene.matches(':hover') || scene.contains(document.activeElement)) return
      // Only the scene's keyframes, not the hint's fade.
      scene.getAnimations({ subtree: true }).forEach((animation) => {
        if (animation instanceof CSSAnimation) animation.currentTime = 0
      })
    }
    // Check once the event is over: during it, :hover can still match and focus
    // may be moving to something inside the scene.
    const rewindSoon = () => {
      clearTimeout(timer)
      timer = setTimeout(rewind)
    }
    scene.addEventListener('mouseleave', rewindSoon)
    scene.addEventListener('focusout', rewindSoon)
    return () => {
      clearTimeout(timer)
      scene.removeEventListener('mouseleave', rewindSoon)
      scene.removeEventListener('focusout', rewindSoon)
    }
  }, [])

  return (
    <ProductShot className={tall ? 'lp-shot--tall' : ''}>
      {/* Focus or a pointer can arrive before the observer does. */}
      <div ref={ref} className="lp-fx" tabIndex={0} onFocus={() => setNear(true)} onPointerEnter={() => setNear(true)}>
        {/* The scenes are this repo's own files, never visitor input. */}
        {near && <div className="lp-fx__art" dangerouslySetInnerHTML={{ __html: svg }} />}
        <span className="lp-fx__hint" aria-hidden="true">
          <Play />
          Hover or tap to play
        </span>
      </div>
    </ProductShot>
  )
}
