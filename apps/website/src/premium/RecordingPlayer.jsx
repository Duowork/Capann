import { useRef, useState } from 'react'
import { ArrowSquareOut } from '@phosphor-icons/react'
import Dialog from '../components/ui/Dialog.jsx'
import IconButton from '../components/ui/IconButton.jsx'

// Session playback (Premium): "Play" on /view-my-links opens the recording in
// this modal, in a plain HTML5 <video> streamed from the link itself (the API
// serves byte ranges), in the redesign's Dialog: a native <dialog> that traps
// focus and closes on Esc; focus goes back to the Play button afterwards.
//
// MediaRecorder writes WebM without a duration, so Chrome reports Infinity and
// the seek bar can't work. Seeking far past the end once makes the browser find
// the real duration; then it rewinds and plays. The extension's Links tab
// (apps/extension/src/sidepanel/player-dialog.tsx) does the same.

export function RecordingPlayer({ item, title, onClose }) {
  const fixingRef = useRef(false)
  const [failed, setFailed] = useState(false)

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
    <Dialog
      title={title}
      onClose={onClose}
      actions={<IconButton href={item.url} target="_blank" rel="noopener noreferrer" label="Open in a new tab" icon={ArrowSquareOut} />}
    >
      {failed ? (
        <p role="alert" className="m-0 px-2 py-10 text-center text-[15px] text-red">
          This recording can’t play here. Open it in a new tab instead.
        </p>
      ) : (
        <video
          src={item.url}
          controls
          playsInline
          preload="metadata"
          onLoadedMetadata={onMetadata}
          onDurationChange={fixDuration}
          onTimeUpdate={fixDuration}
          onError={() => setFailed(true)}
          className="cp-dialog__video max-h-[72dvh]"
        />
      )}
    </Dialog>
  )
}
