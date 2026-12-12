import { Link, useLocation } from 'react-router'

const ICON = `${import.meta.env.BASE_URL}brand/capann-icon.svg`

/**
 * The Capann logo, a link home: the icon (one file for both themes, its ink tile
 * is its own background) and the live wordmark in one colour. Styled by
 * `cp-logo` in @capann/design (28px, 24px on phones). Never tint, outline or
 * rebuild the icon, and never split the wordmark into colours.
 *
 * On the home page it scrolls back to the top instead.
 */
export default function Logo({ className = '', onClick }) {
  const { pathname } = useLocation()
  return (
    <Link
      to="/"
      onClick={(event) => {
        onClick?.(event)
        if (pathname === '/') {
          event.preventDefault()
          window.scrollTo({ top: 0 })
        }
      }}
      aria-label="Capann home"
      className={`cp-logo ${className}`.trim()}
    >
      <img className="cp-logo__icon" src={ICON} alt="" width="28" height="28" />
      <span className="cp-logo__word" aria-hidden="true">
        CAPANN
      </span>
    </Link>
  )
}
