import { useEffect, useId, useRef } from 'react'
import { XCircle } from '@phosphor-icons/react'
import IconButton from './IconButton.jsx'

/**
 * A modal on a scrim (`cp-scrim` + `cp-dialog`). Mount it to open it, unmount
 * it (from `onClose`) to close it.
 *
 * It is a native <dialog> opened with showModal(), which keeps focus inside
 * and makes the rest of the page inert. Close has focus when it opens;
 * Escape, a click on the scrim, and Close close it, and focus goes back to
 * whatever opened it.
 *
 * `actions` are extra icon buttons before Close (e.g. Open in a new tab).
 * Put a video in `cp-dialog__video`.
 */
export default function Dialog({ title, actions, onClose, className = '', children }) {
  const ref = useRef(null)
  const closeRef = useRef(null)
  const titleId = useId()
  // The latest onClose, so the open/close effect runs once per mount.
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return undefined
    const opener = document.activeElement
    dialog.showModal()
    closeRef.current?.focus()
    // "close" is dispatched later, so one from an earlier close (React's dev
    // remount closes and reopens it) can arrive while it is open again.
    const handleClose = () => {
      if (!dialog.open) onCloseRef.current?.()
    }
    dialog.addEventListener('close', handleClose)
    return () => {
      dialog.removeEventListener('close', handleClose)
      if (dialog.open) dialog.close()
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true })
    }
  }, [])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="cp-scrim"
      // A click on the scrim lands on the <dialog> itself.
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close()
      }}
    >
      <div className={`cp-dialog ${className}`.trim()}>
        <div className="cp-dialog__head">
          <h2 id={titleId} className="cp-dialog__title">
            {title}
          </h2>
          {actions}
          <IconButton ref={closeRef} label="Close" icon={XCircle} onClick={() => ref.current?.close()} />
        </div>
        {children}
      </div>
    </dialog>
  )
}
