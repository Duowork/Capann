import { useEffect, useRef, useState } from 'react'
import { CheckCircle, Copy, Monitor } from '@phosphor-icons/react'
import Button from '../../components/ui/Button.jsx'
import TextLink from '../../components/ui/TextLink.jsx'

const SEEN_KEY = 'capann-samples-notice'

/** The first visit in a session on a screen 767px or narrower. */
function firstPhoneVisit() {
  if (typeof window === 'undefined' || !window.matchMedia('(max-width: 767px)').matches) return false
  try {
    return window.sessionStorage.getItem(SEEN_KEY) !== '1'
  } catch {
    // Storage can be off (private modes): show it, it just can't remember.
    return true
  }
}

/**
 * "Best on a desktop": a modal notice (a native <dialog> opened with
 * showModal(), so the page behind is inert) on the first phone visit in a
 * session. "Continue anyway" has focus, and Tab wraps around the notice's
 * three controls instead of leaving for the browser's toolbar. Escape,
 * "Continue anyway", or a tap on the backdrop closes it.
 */
export default function PhoneNotice() {
  const [open, setOpen] = useState(firstPhoneVisit)
  const [copied, setCopied] = useState('')
  const dialogRef = useRef(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!open || !dialog) return undefined
    try {
      window.sessionStorage.setItem(SEEN_KEY, '1')
    } catch {
      // Not remembered: it shows again on the next visit.
    }
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.showModal()
    dialog.querySelector('#pg-continue')?.focus()
    return () => {
      document.body.style.overflow = overflow
      if (dialog.open) dialog.close()
    }
  }, [open])

  useEffect(() => {
    if (!copied) return undefined
    const timer = setTimeout(() => setCopied(''), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  if (!open) return null

  function copyLink() {
    if (!navigator.clipboard) {
      setCopied('fail')
      return
    }
    navigator.clipboard.writeText(window.location.href).then(
      () => setCopied('ok'),
      () => setCopied('fail'),
    )
  }

  return (
    <dialog
      ref={dialogRef}
      className="pg-backdrop"
      aria-labelledby="pg-notice-h"
      aria-describedby="pg-notice-p"
      onCancel={(event) => {
        event.preventDefault()
        setOpen(false)
      }}
      // A tap on the backdrop lands on the <dialog> itself.
      onClick={(event) => {
        if (event.target === event.currentTarget) setOpen(false)
      }}
      onKeyDown={wrapFocus}
    >
      <div className="cp-dialog cp-dialog--notice">
        <Monitor aria-hidden="true" />
        <h2 id="pg-notice-h">Best on a desktop</h2>
        <p id="pg-notice-p">
          This page is for trying the Capann browser extension. You can browse the samples here, but drawing, pointing, and recording need the extension on a desktop browser.
        </p>
        <p>Send yourself the link, and turn on Example marks to see what it does meanwhile.</p>
        <div className="pg-notice__actions pg-notice__actions--3">
          <Button variant={copied === 'ok' ? 'save' : 'primary'} icon={copied === 'ok' ? CheckCircle : Copy} onClick={copyLink}>
            <span aria-live="polite">{copied === 'ok' ? 'Link copied' : copied === 'fail' ? 'Copy failed' : 'Copy link for your computer'}</span>
          </Button>
          <Button id="pg-continue" variant="secondary" onClick={() => setOpen(false)}>
            Continue anyway
          </Button>
          <TextLink to="/">Back to the site</TextLink>
        </div>
      </div>
    </dialog>
  )
}

/** Keeps Tab and Shift+Tab inside the dialog: past the last control is the first, and back. */
function wrapFocus(event) {
  if (event.key !== 'Tab') return
  const items = [...event.currentTarget.querySelectorAll('a[href], button:not([disabled])')]
  const first = items[0]
  const last = items[items.length - 1]
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}
