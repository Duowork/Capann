import { useEffect, useRef, useState } from 'react'
import { CheckCircle, Copy, Timer, WarningCircle } from '@phosphor-icons/react'
import Button from '../components/ui/Button.jsx'
import { copyText, DAY_MS, formatRemaining } from './link-format.js'

const COPIED_MS = 2000

/** Time left on a link: muted, red under a day (time running out), then "Expired". */
export function TimeLeft({ remainingMs }) {
  const urgent = remainingMs > 0 && remainingMs < DAY_MS
  return (
    <span className={urgent ? 'lr__left is-urgent' : 'lr__left'}>
      <Timer aria-hidden="true" />
      {formatRemaining(remainingMs)}
    </span>
  )
}

/**
 * "Copy link": for 2 seconds after a click it is the Save style with "Copied",
 * or "Copy failed". `onResult(copied)` lets the page announce it.
 */
export function CopyLinkButton({ url, onResult, ...rest }) {
  const [state, setState] = useState(null) // null | 'copied' | 'failed'
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])

  async function copy() {
    const copied = await copyText(url)
    setState(copied ? 'copied' : 'failed')
    onResult?.(copied)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setState(null), COPIED_MS)
  }

  const icon = state === 'copied' ? CheckCircle : state === 'failed' ? WarningCircle : Copy
  return (
    <Button variant={state === 'copied' ? 'save' : 'secondary'} size="sm" icon={icon} onClick={copy} {...rest}>
      {state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : 'Copy link'}
    </Button>
  )
}
