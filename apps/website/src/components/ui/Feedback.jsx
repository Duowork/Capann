import { CheckCircle, Info, WarningCircle } from '@phosphor-icons/react'
import { Spinner } from './Button.jsx'

const NOTICE_TONES = {
  info: { className: '', Icon: Info },
  success: { className: 'cp-notice--success', Icon: CheckCircle },
  error: { className: 'cp-notice--error', Icon: WarningCircle },
}

/**
 * A soft-filled message (`cp-notice`): info, success or error, with an
 * optional title and actions (small secondary Buttons). Give an error
 * `role="alert"` when it appears after something the visitor did.
 */
export function Notice({ tone = 'info', title, actions, role, className = '', children }) {
  const { className: toneClass, Icon } = NOTICE_TONES[tone]
  return (
    <div role={role} className={['cp-notice', toneClass, className].filter(Boolean).join(' ')}>
      <Icon aria-hidden="true" />
      <div className="min-w-0">
        {title && <p className="cp-notice__title">{title}</p>}
        {children && <div className="cp-notice__msg">{children}</div>}
        {actions && <div className="cp-notice__actions">{actions}</div>}
      </div>
    </div>
  )
}

/**
 * One line of progress (`cp-status`): a mint dot, or a spinner while `busy`.
 * It is the page's polite live region, so keep it mounted in the same place
 * while its text changes. `quiet` keeps the text for screen readers only.
 */
export function StatusLine({ busy = false, quiet = false, className = '', children }) {
  if (quiet) {
    return (
      <p role="status" className="sr-only">
        {children}
      </p>
    )
  }
  return (
    <p role="status" className={`cp-status m-0 ${className}`.trim()}>
      {children && (busy ? <Spinner /> : <span className="cp-status__dot" aria-hidden="true" />)}
      {children}
    </p>
  )
}

/** A field's error, under it in red. Point the field's `aria-describedby` at its `id`. */
export function InlineError({ id, className = '', children }) {
  return (
    <p id={id} className={`cp-inline-error ${className}`.trim()}>
      {children}
    </p>
  )
}

/** A finished state: the mint check, with whatever follows it (usually the heading). */
export function DoneMark({ className = '', children }) {
  return (
    <div className={`cp-done ${className}`.trim()}>
      <CheckCircle aria-hidden="true" />
      {children}
    </div>
  )
}
