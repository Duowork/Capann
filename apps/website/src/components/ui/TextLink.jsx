import { Link } from 'react-router'

const VARIANTS = { default: '', muted: 'cp-link--muted', plain: 'cp-link--plain' }

/**
 * Underlined text (`cp-link`): the underline goes from `link-underline` to the
 * full colour on hover. `muted` is grey until hovered, `plain` has no
 * underline. A route with `to`, a plain anchor with `href`. `external` opens a
 * new tab and says so to screen readers.
 */
export default function TextLink({ variant = 'default', to, href, external = false, className = '', children, ...rest }) {
  const classes = ['cp-link', VARIANTS[variant], className].filter(Boolean).join(' ')

  if (to !== undefined) {
    return (
      <Link to={to} className={classes} {...rest}>
        {children}
      </Link>
    )
  }
  return (
    <a href={href} className={classes} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})} {...rest}>
      {children}
      {external && <span className="sr-only"> (opens in a new tab)</span>}
    </a>
  )
}
