import { useEffect, useRef, useState } from 'react'
import { ArrowLeft } from '@phosphor-icons/react'
import { linkKind } from '@capann/contract'
import TextLink from '../components/ui/TextLink.jsx'
import { formatSize } from './link-format.js'
import { CopyLinkButton, TimeLeft } from './LinkParts.jsx'

// Session playback (Premium): Play on /view-my-links opens the recording on
// its own page (`?play=<id>`, so the browser's Back returns to the list), in
// a plain HTML5 <video> streamed from the link itself (the API serves byte
// ranges). View on a screenshot opens the image on the same page. Focus goes
// to the title when it opens.
//
// MediaRecorder writes WebM without a duration, so Chrome reports Infinity and
// the seek bar can't work. Seeking far past the end once makes the browser find
// the real duration; then it rewinds and plays. The extension's Links tab
// (apps/extension/src/sidepanel/player-dialog.tsx) does the same.

/**
 * `backTo` is the list's URL; `onBack` may take over the click (to go back in
 * history instead). `onCopied(copied)` lets the page announce a copy.
 */
export function RecordingPlayer({ item, title, remainingMs, backTo, onBack, onCopied }) {
  const titleRef = useRef(null)
  const fixingRef = useRef(false)
  const [failed, setFailed] = useState(false)
  const size = formatSize(item.size)
  const screenshot = linkKind(item.url) === 'screenshot'

  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true })
  }, [])

  const start = (video) => {
    video.play().catch(() => {})
  }

  function onMetadata(event) {
    const video = event.currentTarget
    if (Number.isFinite(video.duration)) return start(video)
    fixingRef.current = true
    video.currentTime = Number.MAX_SAFE_INTEGER
  }

  function fixDuration(event) {
    const video = event.currentTarget
    if (!fixingRef.current || !Number.isFinite(video.duration)) return
    fixingRef.current = false
    video.currentTime = 0
    start(video)
  }

  return (
    <>
      <div className="pp-top">
        <div className="pp-id">
          <TextLink variant="muted" to={backTo} onClick={onBack} className="pp-back">
            <ArrowLeft aria-hidden="true" />
            Your links
          </TextLink>
          <h1 ref={titleRef} tabIndex={-1} className="pp-title">
            {title}
          </h1>
          <p className="pp-meta">
            <TimeLeft remainingMs={remainingMs} />
            {size && (
              <>
                <span aria-hidden="true">·</span>
                <span>{size}</span>
              </>
            )}
          </p>
        </div>
        <div className="pp-actions">
          <CopyLinkButton url={item.url} onResult={onCopied} />
        </div>
      </div>

      {failed ? (
        <p className="pp-error" role="alert">
          <span>
            {screenshot ? 'This screenshot can’t show here.' : 'This recording can’t play here.'}{' '}
            <TextLink href={item.url} external>
              Open it in a new tab
            </TextLink>{' '}
            instead.
          </span>
        </p>
      ) : screenshot ? (
        <img src={item.url} alt={title} onError={() => setFailed(true)} className="pp-video" />
      ) : (
        <video
          src={item.url}
          controls
          playsInline
          preload="metadata"
          aria-label={title}
          onLoadedMetadata={onMetadata}
          onDurationChange={fixDuration}
          onTimeUpdate={fixDuration}
          onError={() => setFailed(true)}
          className="pp-video"
        />
      )}
    </>
  )
}
