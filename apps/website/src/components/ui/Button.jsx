import { useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router'
import { CircleNotch } from '@phosphor-icons/react'

const VARIANTS = { primary: 'cp-btn--primary', secondary: 'cp-btn--secondary', save: 'cp-btn--save' }

/** A spinning CircleNotch: the busy state of a Button, and the StatusLine's while busy. */
export function Spinner() {
  return (
    <span className="cp-spin" aria-hidden="true">
      <CircleNotch />
    </span>
  )
}

/**
 * The site's button (`cp-btn`). One primary (violet) per view; secondary is a
 * soft fill, Save is mint. A link when given `to` (a route) or `href`, a
 * <button> otherwise.
 *
 * `busy`: the spinner replaces the icon and the label should say what is
 * happening ("Opening checkout…"). The button keeps at least the width it had
 * before, and ignores clicks until it is done.
 */
export default function Button({
  variant = 'primary',
  size,
  block = false,
  icon: Icon,
  busy = false,
  to,
  href,
  className = '',
  onClick,
  children,
  ...rest
}) {
  const ref = useRef(null)
  const restingWidth = useRef(0)

  // Remember the width while idle, and hold it while busy, so a busy label
  // never makes the button shrink.
  useLayoutEffect(() => {
    const button = ref.current
    if (!button) return
    if (busy) {
      if (restingWidth.current) button.style.minWidth = `${restingWidth.current}px`
    } else {
      button.style.minWidth = ''
      restingWidth.current = button.offsetWidth
    }
  })

  const classes = [
    'cp-btn',
    VARIANTS[variant],
    size === 'sm' && 'cp-btn--sm',
    block && 'cp-btn--block',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  const props = {
    ref,
    className: classes,
    'aria-busy': busy || undefined,
    onClick: (event) => {
      if (busy) {
        event.preventDefault()
        return
      }
      onClick?.(event)
    },
    ...rest,
  }

  const content = (
    <>
      {busy ? <Spinner /> : Icon && <Icon aria-hidden="true" />}
      {children}
    </>
  )

  if (to !== undefined) {
    return (
      <Link to={to} {...props}>
        {content}
      </Link>
    )
  }
  if (href !== undefined) {
    return (
      <a href={href} {...props}>
        {content}
      </a>
    )
  }
  return (
    <button type="button" {...props}>
      {content}
    </button>
  )
}
