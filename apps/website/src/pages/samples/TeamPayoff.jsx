import { useLocation } from 'react-router'
import { ArrowLeft, Copy, Timer } from '@phosphor-icons/react'
import Button from '../../components/ui/Button.jsx'
import TextLink from '../../components/ui/TextLink.jsx'
import { getCapannLink } from '../../components/frame/links.js'

/**
 * "Then show your team": recording and Premium links, beside a drawn still of
 * the shared recording's page (its colours are the drawn page's own, the same
 * in both themes). Stacks under 900px.
 */
export default function TeamPayoff() {
  const { pathname } = useLocation()
  return (
    <section className="pg-team" aria-labelledby="team-h">
      <div className="pg-team__copy">
        <h2 className="type-subheading" id="team-h">
          Then show your team
        </h2>
        <p className="type-body">
          Record a short walkthrough of your marks. With Premium, stopping the recording gives you a link, and your team watches it with every mark in place. No meeting, no long message.
        </p>
        <div className="pg-team__acts">
          <Button {...getCapannLink(pathname)}>Get Capann free</Button>
          <TextLink to="/#premium">See Premium</TextLink>
        </div>
      </div>
      <figure className="pg-team__shot" role="img" aria-label="What your team sees: the shared recording, playing with the marks in place">
        <div className="pg-team__bar">
          <ArrowLeft aria-hidden="true" /> Your links
        </div>
        <div className="pg-team__title">Recording from Dec 10, 2026, 2:32 PM</div>
        <div className="pg-team__meta">
          <Timer aria-hidden="true" /> 6d 23h left · 12.4 MB
          <span className="pg-team__copybtn">
            <Copy aria-hidden="true" />
            Copy link
          </span>
        </div>
        <div className="pg-team__video">
          <div className="pg-team__page">
            <div className="pg-team__side" />
            <div className="pg-team__main">
              <span className="pg-team__tile" />
              <span className="pg-team__tile" />
              <span className="pg-team__tile" />
              <span className="pg-team__sheet" />
              <svg className="pg-team__ring" viewBox="0 0 120 60" preserveAspectRatio="none">
                <path
                  d="M14 10 C 50 0, 116 4, 114 30 C 112 56, 40 60, 12 50 C -4 44, -2 14, 26 8"
                  fill="none"
                  stroke="#FACC15"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              <span className="pg-team__note">Up from 74%. Ship it?</span>
            </div>
          </div>
          <div className="pg-team__controls">
            <svg width="12" height="12" viewBox="0 0 16 16">
              <rect x="3" y="2" width="3.5" height="12" rx="1" fill="#FFFFFF" />
              <rect x="9.5" y="2" width="3.5" height="12" rx="1" fill="#FFFFFF" />
            </svg>
            <span className="pg-team__track">
              <span />
            </span>
          </div>
        </div>
      </figure>
    </section>
  )
}
