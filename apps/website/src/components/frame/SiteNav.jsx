import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import Logo from '../Logo.jsx'
import ThemeToggle from '../ThemeToggle.jsx'
import Button from '../ui/Button.jsx'
import TextLink from '../ui/TextLink.jsx'
import { CornerFrame } from '../ui/Motif.jsx'
import FrameLink from './FrameLink.jsx'
import { GET_CAPANN_SECTION, NAV_LINKS, isCurrentLink } from './links.js'

const GLASS_AFTER = 12 // px scrolled before the nav turns to glass
const MENU_ID = 'cp-menu'
const PHONE_MENU_UNTIL = '(min-width: 900px)'

/** "Get Capann free": the pricing section, in-page on the home page. */
function getCapannProps(pathname) {
  return pathname === '/' ? { href: `#${GET_CAPANN_SECTION}` } : { to: `/#${GET_CAPANN_SECTION}` }
}

/**
 * The floating nav at the top of every page (`cp-navwrap` + `cp-nav`, named
 * "Main"), with the phone menu under 900px. Transparent at the top, glass after
 * 12px of scrolling. "Try it" is current on its page.
 *
 * `minimal` (the Premium pages): the logo, "Back to site" and the theme
 * switch; no section links, button or menu.
 */
export default function SiteNav({ minimal = false }) {
  const { pathname } = useLocation()
  const [scrolled, setScrolled] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuPath, setMenuPath] = useState(pathname)
  const toggleRef = useRef(null)
  const sheetRef = useRef(null)

  // A new page (back button, a link) closes the menu.
  if (menuPath !== pathname) {
    setMenuPath(pathname)
    setMenuOpen(false)
  }

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > GLASS_AFTER)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const closeMenu = useCallback(({ returnFocus = true } = {}) => {
    // Unlock scrolling now, not after the render, so a section link chosen in
    // the menu can scroll the page straight away.
    document.documentElement.style.overflow = ''
    setMenuOpen(false)
    if (returnFocus) toggleRef.current?.focus()
  }, [])

  // While open: page scroll locked, focus on the first link and kept in the
  // sheet and the toggle, Escape closes, and so does a window wider than a phone.
  useEffect(() => {
    if (!menuOpen) return undefined
    const sheet = sheetRef.current
    const focusables = () => [toggleRef.current, ...sheet.querySelectorAll('a, button')].filter(Boolean)

    document.documentElement.style.overflow = 'hidden'
    sheet.querySelector('a')?.focus()

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeMenu()
        return
      }
      if (event.key !== 'Tab') return
      const items = focusables()
      const index = items.indexOf(document.activeElement)
      const last = items.length - 1
      const next = event.shiftKey ? (index <= 0 ? last : index - 1) : index === last ? 0 : index + 1
      event.preventDefault()
      items[next].focus()
    }
    const wide = window.matchMedia(PHONE_MENU_UNTIL)
    const onWide = (event) => {
      if (event.matches) closeMenu({ returnFocus: false })
    }

    document.addEventListener('keydown', onKeyDown)
    wide.addEventListener('change', onWide)
    return () => {
      document.documentElement.style.overflow = ''
      document.removeEventListener('keydown', onKeyDown)
      wide.removeEventListener('change', onWide)
    }
  }, [menuOpen, closeMenu])

  const navClass = ['cp-nav', scrolled && 'is-scrolled', menuOpen && 'is-menu-open'].filter(Boolean).join(' ')

  return (
    <>
      <div className="cp-navwrap">
        <nav className={navClass} aria-label="Main">
          <Logo onClick={() => menuOpen && closeMenu({ returnFocus: false })} />
          {minimal ? (
            <div className="cp-nav__end">
              <TextLink variant="muted" to="/">
                Back to site
              </TextLink>
              <ThemeToggle />
            </div>
          ) : (
            <>
              <ul className="cp-nav__links">
                {NAV_LINKS.map((link) => (
                  <li key={link.label}>
                    <FrameLink link={link} className="cp-nav__link" />
                  </li>
                ))}
              </ul>
              <div className="cp-nav__end">
                <ThemeToggle />
                <Button size="sm" className="lp-nav-cta" {...getCapannProps(pathname)}>
                  <span className="lp-btn-long">Get Capann free</span>
                  <span className="lp-btn-short">Get Capann</span>
                </Button>
                <MenuToggle ref={toggleRef} open={menuOpen} onClick={() => (menuOpen ? closeMenu() : setMenuOpen(true))} />
              </div>
            </>
          )}
        </nav>
      </div>
      {!minimal && <MenuSheet ref={sheetRef} open={menuOpen} pathname={pathname} onNavigate={() => closeMenu({ returnFocus: false })} />}
    </>
  )
}

/** Two drawn bars that cross into an X. Phones only. */
function MenuToggle({ ref, open, onClick }) {
  return (
    <button
      ref={ref}
      type="button"
      className="lp-burger"
      aria-label={open ? 'Close menu' : 'Open menu'}
      aria-expanded={open}
      aria-controls={MENU_ID}
      onClick={onClick}
    >
      <span />
      <span />
    </button>
  )
}

/**
 * The phone menu: a full-screen sheet under the nav, a modal dialog named
 * "Menu". Links numbered 01 to 06 rise in one after another; the one button
 * sits at the bottom, in thumb reach. The current page's link gets a corner
 * frame.
 */
function MenuSheet({ ref, open, pathname, onNavigate }) {
  return (
    <div ref={ref} id={MENU_ID} className="lp-sheet" role="dialog" aria-modal="true" aria-label="Menu" hidden={!open}>
      <ol className="lp-sheet__links">
        {NAV_LINKS.map((link, index) => (
          <li key={link.label} style={{ '--i': index }}>
            <FrameLink link={link} onNavigate={onNavigate}>
              <span className="lp-sheet__num" aria-hidden="true">
                {String(index + 1).padStart(2, '0')}
              </span>
              <span className="lp-sheet__label">
                {link.label}
                {isCurrentLink(link, pathname) && <CornerFrame />}
              </span>
            </FrameLink>
          </li>
        ))}
      </ol>
      <div className="lp-sheet__foot">
        <Button block onClick={onNavigate} {...getCapannProps(pathname)}>
          Get Capann free
        </Button>
      </div>
    </div>
  )
}
