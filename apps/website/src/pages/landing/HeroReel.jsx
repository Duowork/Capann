import { useEffect, useRef, useState } from 'react'
import { ProductShot } from '../../components/ui/Content.jsx'
import reelDesktop from '../../assets/reel/capann-hero-reel.mp4'
import reelPhone from '../../assets/reel/capann-hero-reel-phone.mp4'
import posterDesktop from '../../assets/reel/capann-hero-reel-poster.jpg'
import posterPhone from '../../assets/reel/capann-hero-reel-poster-phone.jpg'
import { clamp01, prefersReducedMotion } from './motion.js'

// The reel: four stories back to back, then a 4.4s end card (34.6s to 39s)
// that keeps story 4 full. When the launch video replaces the files in
// src/assets/reel/, update these if its stories are timed differently.
const STORIES = [
  { label: 'Review a build', start: 0, length: 8.6 },
  { label: 'Teach a lesson', start: 8.6, length: 8.2 },
  { label: 'Report a bug', start: 16.8, length: 9.1 },
  { label: 'Demo a deal', start: 25.9, length: 8.7 },
]

// Desktop is 1920 × 1062; the phone cut is 1080 × 1350 (4:5) with the camera
// panning to the action. Both posters are the frame at 7s.
const CUTS = {
  desktop: { src: reelDesktop, poster: posterDesktop },
  phone: { src: reelPhone, poster: posterPhone },
}
const PHONE = '(max-width: 639px)'
const currentCut = () => (window.matchMedia(PHONE).matches ? 'phone' : 'desktop')

const DESCRIPTION =
  'Capann at work in four browser tabs: reviewing a checkout and getting it shipped, teaching a lesson that students watch back, filing a bug until it is fixed, and a recorded sales demo the client replies to. It ends on: Draw on any web page. Record it. Share it.'

function storyAt(time) {
  const index = STORIES.findIndex(({ start, length }) => time < start + length)
  return index === -1 ? STORIES.length - 1 : index
}

/**
 * HeroReel: the launch-video slot, playing the rendered reel (muted, looping,
 * inline). The story bar's fills follow the video's time; a story button jumps
 * to its start. It plays only while on screen in a visible tab, starts paused
 * on its poster with reduced motion, and tilts flat as it scrolls into place.
 */
export default function HeroReel() {
  const reelRef = useRef(null)
  const tiltRef = useRef(null)
  const videoRef = useRef(null)
  const fillRefs = useRef([])
  // Where to pick up after swapping between the desktop and phone files.
  const resumeAt = useRef(0)
  const [cut, setCut] = useState(currentCut)
  const [paused, setPaused] = useState(prefersReducedMotion)
  const [inView, setInView] = useState(false)
  const [story, setStory] = useState(0)
  const playing = !paused && inView

  // Swap files at 639px, keeping the time.
  useEffect(() => {
    const query = window.matchMedia(PHONE)
    const onChange = () => {
      resumeAt.current = videoRef.current?.currentTime ?? 0
      setCut(query.matches ? 'phone' : 'desktop')
    }
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  // On screen and in a visible tab.
  useEffect(() => {
    const reel = reelRef.current
    let onScreen = false
    const update = () => setInView(onScreen && !document.hidden)
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting
      update()
    })
    observer.observe(reel)
    document.addEventListener('visibilitychange', update)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', update)
    }
  }, [])

  // Play or pause to match; a new file (`cut`) starts paused, so play it again.
  useEffect(() => {
    const video = videoRef.current
    if (!playing) {
      video.pause()
      return
    }
    video.play().catch((error) => {
      // The browser refused to autoplay (data saver, low power): show the play
      // button, so a press can start it. An AbortError only means a pause or a
      // file swap interrupted this play(), and the next state takes over.
      if (error.name === 'NotAllowedError') setPaused(true)
    })
  }, [playing, cut])

  // The story bar follows the video: every frame while it plays, and after a jump.
  useEffect(() => {
    const video = videoRef.current
    let frame = 0
    const sync = () => {
      const time = video.currentTime || 0
      STORIES.forEach(({ start, length }, index) => {
        const fill = fillRefs.current[index]
        if (fill) fill.style.transform = `scaleX(${clamp01((time - start) / length).toFixed(4)})`
      })
      setStory(storyAt(time))
    }
    const tick = () => {
      sync()
      frame = requestAnimationFrame(tick)
    }
    const start = () => {
      if (!frame) frame = requestAnimationFrame(tick)
    }
    const stop = () => {
      cancelAnimationFrame(frame)
      frame = 0
      sync()
    }
    video.addEventListener('playing', start)
    video.addEventListener('pause', stop)
    video.addEventListener('seeked', sync)
    return () => {
      cancelAnimationFrame(frame)
      video.removeEventListener('playing', start)
      video.removeEventListener('pause', stop)
      video.removeEventListener('seeked', sync)
    }
  }, [])

  // Tilt into place: leaned back (rotateX 18deg, scale 0.94) until it has
  // scrolled up through 70% of the window, then flat. None with reduced motion.
  useEffect(() => {
    const tilt = tiltRef.current
    let frame = 0
    const update = () => {
      frame = 0
      if (prefersReducedMotion()) {
        tilt.style.setProperty('--tilt', '0')
        return
      }
      const height = window.innerHeight
      const progress = clamp01((height - tilt.getBoundingClientRect().top) / (height * 0.7))
      tilt.style.setProperty('--tilt', (1 - progress).toFixed(3))
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    let disposed = false
    update()
    // The headline's web font moves the reel once it loads.
    document.fonts?.ready.then(() => {
      if (!disposed) schedule()
    })
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [])

  function onLoadedMetadata(event) {
    if (!resumeAt.current) return
    event.currentTarget.currentTime = resumeAt.current
    resumeAt.current = 0
  }

  function jumpTo(start) {
    videoRef.current.currentTime = start + 0.01
  }

  return (
    <div ref={reelRef} className="lp-reel lp-hero__shot">
      <div ref={tiltRef} className="lp-reel__tilt">
        <ProductShot>
          <video
            ref={videoRef}
            className="hr-video"
            src={CUTS[cut].src}
            poster={CUTS[cut].poster}
            muted
            loop
            playsInline
            preload="metadata"
            aria-label={DESCRIPTION}
            onLoadedMetadata={onLoadedMetadata}
          />
        </ProductShot>
      </div>
      <div className="hr-bar">
        <button
          type="button"
          className="hr-play"
          aria-label={paused ? 'Play the Capann reel' : 'Pause the Capann reel'}
          aria-pressed={paused}
          onClick={() => setPaused((value) => !value)}
        >
          {paused ? (
            <svg className="hr-icon-play" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7.5 4.8 L19.5 12 L7.5 19.2 Z" fill="currentColor" />
            </svg>
          ) : (
            <svg className="hr-icon-pause" viewBox="0 0 24 24" aria-hidden="true">
              <rect x="6" y="4.5" width="4.2" height="15" rx="1.2" fill="currentColor" />
              <rect x="13.8" y="4.5" width="4.2" height="15" rx="1.2" fill="currentColor" />
            </svg>
          )}
        </button>
        <div className="hr-segs" role="group" aria-label="Jump to a story">
          {STORIES.map(({ label, start }, index) => (
            <button
              key={label}
              type="button"
              className={index === story ? 'hr-seg-btn is-on' : 'hr-seg-btn'}
              aria-label={`Play story ${index + 1} of ${STORIES.length}: ${label}`}
              aria-current={index === story}
              onClick={() => jumpTo(start)}
            >
              <span>{label}</span>
              <span className="hr-track" aria-hidden="true">
                <i
                  ref={(node) => {
                    fillRefs.current[index] = node
                  }}
                />
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
