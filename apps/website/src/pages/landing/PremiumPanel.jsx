import { useEffect, useState } from 'react'
import { CheckCircle, ImageSquare, Timer } from '@phosphor-icons/react'
import TextLink from '../../components/ui/TextLink.jsx'
import { currentTheme } from '../../theme.js'
import { PAY_PER_DAY } from '@capann/contract'
import { formatUsd, MONTHLY_LABEL } from './prices.js'
import styledScreenshot from './scenes/styled-screenshot.svg?raw'

const opposite = (theme) => (theme === 'light' ? 'dark' : 'light')

/** The page's theme, followed as it changes (the toggle sets `data-theme` on <html>). */
function usePageTheme() {
  const [theme, setTheme] = useState(currentTheme)
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(currentTheme()))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])
  return theme
}

/**
 * "Why go Premium?": the page's one full-width break, a rounded panel always
 * in the opposite theme to the page. The headline, a line and the price sit in
 * the middle; Premium's benefits are four illustration cards, tilted in the
 * corners from 1280px up and a grid of 3, 2 or 1 columns below. Each card
 * keeps its own theme. The only motion is the page scrolling under its marks,
 * because that is the feature (still with reduced motion). The styled
 * screenshot is the handoff's drawing, static.
 */
export default function PremiumPanel() {
  const theme = opposite(usePageTheme())
  return (
    <section className="lp-prem" id="premium" data-theme={theme} aria-labelledby="prem-h">
      <div className="lp-prem__center">
        <h2 className="lp-prem__h" id="prem-h">
          Why go Premium?
        </h2>
        <p className="lp-prem__s">Annotating, screenshots, and recordings up to 3 minutes are free. Premium is for when your work leaves your screen.</p>
        <p className="lp-prem__l">
          {MONTHLY_LABEL} a month, or {formatUsd(PAY_PER_DAY.usd)} a day for {PAY_PER_DAY.minDays} days or more.{' '}
          <TextLink href="#pricing">See pricing</TextLink>
        </p>
      </div>
      <div className="lp-prem__ills">
        <figure className="lp-ill lp-ill--a lp-ill--line" data-theme="dark" style={{ '--tilt': '-7deg' }}>
          <div className="lp-vid" aria-hidden="true">
            <i className="bar" style={{ width: '62%' }} />
            <i className="bar" style={{ width: '44%' }} />
            <i className="box" />
            <span className="lp-vid__play" />
          </div>
          <div className="lp-prog" aria-hidden="true">
            <span>0:42</span>
            <b />
            <span>2:15</span>
          </div>
          <figcaption>
            <p className="lp-ill__t">Play it back in one click</p>
            <p className="lp-ill__x">Open any shared screenshot or recording right from your list of links.</p>
          </figcaption>
        </figure>
        <figure className="lp-ill lp-ill--b lp-ill--line" data-theme="light" style={{ '--tilt': '6deg' }}>
          <span className="lp-copied">
            <CheckCircle aria-hidden="true" />
            Link copied
          </span>
          <div className="lp-field">api.capann.duowork.tech/r/8f3c2a…</div>
          <span className="lp-chip">
            <Timer aria-hidden="true" />
            6d 23h left
          </span>
          <figcaption>
            <p className="lp-ill__t">Share a link, not a file</p>
            <p className="lp-ill__x">Stop recording, or press Link on a screenshot, and the link is copied. It clears itself after 7 days.</p>
          </figcaption>
        </figure>
        <figure className="lp-ill lp-ill--d lp-ill--line" data-theme="light" style={{ '--tilt': '-5deg' }}>
          <div className="lp-paper" aria-hidden="true">
            <div className="lp-paper__page">
              {[80, 92, 70, null, 86, 64, 90, 76, 84, 60].map((width, i) =>
                width ? <i key={i} style={{ width: `${width}%` }} /> : <i key={i} className="mk" />,
              )}
            </div>
          </div>
          <figcaption>
            <p className="lp-ill__t">Marks that scroll with the page</p>
            <p className="lp-ill__x">They stay on what they point at. On the free plan they stay put on screen.</p>
          </figcaption>
        </figure>
        <figure className="lp-ill lp-ill--shot lp-ill--line" data-theme="light" style={{ '--tilt': '4deg' }}>
          <div className="cp-shot">
            <div className="lp-fx" dangerouslySetInnerHTML={{ __html: styledScreenshot }} />
          </div>
          <figcaption className="lp-ill__cap">
            <ImageSquare aria-hidden="true" />
            <b>Styled screenshots.</b>Made with Capann’s own Screenshot tool.
          </figcaption>
        </figure>
      </div>
    </section>
  )
}
