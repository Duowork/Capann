import Logo from '../Logo.jsx'
import { BrowserSupport } from '../ui/Content.jsx'
import FrameLink from './FrameLink.jsx'
import { FOOTER_COLUMNS } from './links.js'

// The year the site was built (vite.config.js), so the page never shows a
// visitor's wrong clock.
const YEAR = import.meta.env.BUILD_YEAR

/**
 * The footer on every page: the logo with BrowserSupport under it, then four
 * columns of muted links (Product, Use cases, Help, Duowork) on a hairline, and
 * the copyright row. The current page's link is marked (a use case on its own
 * page, Playground, Privacy). `gap`: the space above it (`cp-footer-gap`);
 * the Premium pages leave it to their column.
 */
export default function SiteFooter({ gap = true }) {
  return (
    <footer className={gap ? 'cp-col cp-footer-gap w-full' : 'cp-col w-full'}>
      <div className="cp-footer">
        <div className="cp-footer__top">
          <div className="cp-footer__brand">
            <Logo />
            <BrowserSupport variant="footer" />
          </div>
          <div className="cp-footer__cols cp-footer__cols--4">
            {FOOTER_COLUMNS.map((column) => (
              <div key={column.title} className={column.wide ? 'cp-footer__col cp-footer__col--wide' : 'cp-footer__col'}>
                <h2>{column.title}</h2>
                <ul>
                  {column.links.map((link) => (
                    <li key={link.label}>
                      <FrameLink link={link} className="cp-link cp-link--muted" />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <div className="cp-footer__bottom">
          <span>© {YEAR} Capann</span>
          <span>A Duowork product</span>
        </div>
      </div>
    </footer>
  )
}
