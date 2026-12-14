import { Link, useLocation } from 'react-router'
import { isCurrentLink } from './links.js'

/**
 * One link from `links.js`. A home page section is an in-page anchor on the
 * home page (the browser scrolls to it, smoothly unless motion is reduced) and
 * a route back to it elsewhere (LandingPage scrolls to it on arrival). A route
 * is marked `aria-current="page"` on its own page. An external link opens a
 * new tab and says so; a `mailto:` link opens the mail app in place.
 *
 * `children` replace the label (the phone menu adds its numbers).
 */
export default function FrameLink({ link, className, onNavigate, children }) {
  const { pathname } = useLocation()
  const content = children ?? link.label

  if (link.section) {
    return pathname === '/' ? (
      <a href={`#${link.section}`} onClick={onNavigate} className={className}>
        {content}
      </a>
    ) : (
      <Link to={`/#${link.section}`} onClick={onNavigate} className={className}>
        {content}
      </Link>
    )
  }
  if (link.to) {
    return (
      <Link to={link.to} aria-current={isCurrentLink(link, pathname) ? 'page' : undefined} onClick={onNavigate} className={className}>
        {content}
      </Link>
    )
  }
  // An email address opens the visitor's mail app, not a page or a tab.
  if (link.href.startsWith('mailto:')) {
    return (
      <a href={link.href} onClick={onNavigate} className={className}>
        {content}
      </a>
    )
  }
  return (
    <a href={link.href} target="_blank" rel="noopener noreferrer" onClick={onNavigate} className={className}>
      {content}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  )
}
