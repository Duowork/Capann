import { CircleNotch } from '@phosphor-icons/react'
import { DoneMark as DoneMarkBase, Notice as NoticeBase, StatusLine as StatusLineBase } from '../components/ui/Feedback.jsx'
import { INSTALL_URL } from './config.js'

// Shared layout for the Capann Premium pages (/verify, /view-my-links,
// /upgraded), in the site's design approach (apps/website/AGENTS.md): a plain
// Sora heading and the content straight on the page (no card). The frame
// around it (the minimal nav, the footer) comes from App.jsx. Plus small
// building blocks for status, notices and buttons; Phase 7 of the redesign
// rebuilds these pages.

const BASE = import.meta.env.BASE_URL

// Components from @capann/design (packages/design/capann.css).
export const PRIMARY_BUTTON = 'cp-button cp-button--primary'

export const SECONDARY_BUTTON = 'cp-button cp-button--secondary'

const CONTAINER = 'w-full max-w-[1280px] mx-auto px-[clamp(20px,5vw,56px)]'

export function PremiumLayout({ wide = false, children }) {
  return (
    <main className={`${CONTAINER} pt-[96px]`}>
      <div className={`pt-[clamp(40px,6vw,80px)] ${wide ? 'max-w-[880px]' : 'max-w-[720px]'}`}>{children}</div>
    </main>
  )
}

/** The page's one heading: Sora, sentence case, one colour (like /privacy). */
export function PageHeading({ children }) {
  return (
    <h1 className="cp-title wrap-anywhere text-[clamp(40px,5.4vw,64px)]">
      {children}
    </h1>
  )
}

/** The sentence under the heading. */
export function Lead({ children }) {
  return <p className="cp-lead mt-6">{children}</p>
}

/** A finished state: the mint check above the heading. */
export function DoneMark() {
  return <DoneMarkBase className="mb-6" />
}

export function Spinner({ size = 18, className = '' }) {
  return <CircleNotch size={size} weight="bold" aria-hidden="true" className={`flex-none motion-safe:animate-spin ${className}`} />
}

/**
 * The page's one polite live region (the redesign's StatusLine). Keep it
 * mounted in the same place across state changes so screen readers announce
 * updates. `quiet` keeps the text for assistive tech but hides it visually.
 */
export function StatusLine({ busy = false, quiet = false, children }) {
  return (
    <StatusLineBase busy={busy} quiet={quiet} className="mt-6 min-h-[22px]">
      {children}
    </StatusLineBase>
  )
}

/** The redesign's Notice, spaced for these pages. */
export function Notice(props) {
  return <NoticeBase {...props} className="mt-8" />
}

/** Opens the install page in a new tab so this tab stays put for "Check again". */
export function InstallLink({ className = PRIMARY_BUTTON }) {
  const href = INSTALL_URL || `${BASE}#pricing`
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      Install Capann Premium
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  )
}
