import { UseCaseActions } from './UseCaseHero.jsx'

/** The closing band before the footer: the page's own heading, one line, and the hero's two actions. */
export default function UseCaseCta({ heading }) {
  return (
    <section className="cp-col" aria-labelledby="ucp-cta-h">
      <div className="ucp-cta">
        <h2 className="type-section-heading" id="ucp-cta-h">
          {heading}
        </h2>
        <p className="ucp-lead">Capann is free to install, and works on any page you open in Chrome, Edge or Brave.</p>
        <UseCaseActions />
      </div>
    </section>
  )
}
