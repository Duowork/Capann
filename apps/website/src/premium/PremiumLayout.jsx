import { ArrowClockwise, CheckCircle } from '@phosphor-icons/react'
import Button from '../components/ui/Button.jsx'
import { StatusLine as StatusLineBase } from '../components/ui/Feedback.jsx'
import { INSTALL_URL } from './config.js'
import './premium-pages.css'

// The Premium pages (/verify, /upgraded, /view-my-links and its player), as
// Phase 7 of the redesign has them (premium-pages.css): one narrow column
// straight on the page, between the minimal nav and the footer (App.jsx). In
// order: an optional success icon, the title, a lead, a status line or
// notices, then actions.

const BASE = import.meta.env.BASE_URL

const COLUMNS = { task: 'pm-col', list: 'pm-col pm-col--list', player: 'pm-col pm-col--player' }

/** The page: `task` (720px), `list` (880px, the links) or `player` (960px). */
export function PremiumPage({ column = 'task', children }) {
  return (
    <main className="cp-col">
      <div className={COLUMNS[column]}>{children}</div>
    </main>
  )
}

/** The page's one heading. */
export function PageTitle({ children }) {
  return <h1 className="pm-title">{children}</h1>
}

/** The sentence under the heading. */
export function Lead({ children }) {
  return <p className="pm-lead">{children}</p>
}

/** A finished state: the mint check above the heading. */
export function DoneMark() {
  return <CheckCircle className="pm-done" aria-hidden="true" />
}

/**
 * The page's one polite live region (the redesign's StatusLine). Keep it
 * mounted in the same place across state changes so screen readers announce
 * updates. `quiet` keeps the text for assistive tech but hides it visually.
 */
export function StatusLine({ busy = false, quiet = false, children }) {
  return (
    <StatusLineBase busy={busy} quiet={quiet} className="pm-status">
      {children}
    </StatusLineBase>
  )
}

/** Where the page's Notices go. */
export function Notices({ children }) {
  return <div className="pm-notices">{children}</div>
}

/** The page's buttons, under everything else; stacked full width on phones. */
export function Actions({ children }) {
  return <div className="pm-actions">{children}</div>
}

/** A secondary "Check again" or "Try again": small inside a Notice, full size in Actions. */
export function RetryButton({ small = false, onClick, children = 'Check again' }) {
  return (
    <Button variant="secondary" size={small ? 'sm' : undefined} icon={ArrowClockwise} onClick={onClick}>
      {children}
    </Button>
  )
}

/** Opens the install page in a new tab so this tab stays put for "Check again". */
export function InstallButton() {
  return (
    <Button href={INSTALL_URL || `${BASE}#pricing`} target="_blank" rel="noopener noreferrer">
      Install Capann Premium
      <span className="sr-only"> (opens in a new tab)</span>
    </Button>
  )
}
