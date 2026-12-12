import { Link } from 'react-router'

const ICON = `${import.meta.env.BASE_URL}brand/capann-icon.svg`

/**
 * The Capann logo, a link home: the icon (one file for both themes, its ink tile
 * is its own background) and the live wordmark in one colour. Styled by
 * `cp-logo` in @capann/design (28px, 24px on phones). Never tint, outline or
 * rebuild the icon, and never split the wordmark into colours.
 */
export default function Logo({ className = '', onClick }) {
  return (
    <Link to="/" onClick={onClick} aria-label="Capann home" className={`cp-logo ${className}`}>
      <img className="cp-logo__icon" src={ICON} alt="" width="28" height="28" />
      <span className="cp-logo__word" aria-hidden="true">
        CAPANN
      </span>
    </Link>
  )
}
