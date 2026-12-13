import { Component, Suspense, use, useEffect } from 'react'
import TextLink from '../components/ui/TextLink.jsx'
import { loadUseCase } from '../content/use-cases/pages.js'
import UseCaseHero from './use-cases/UseCaseHero.jsx'
import StepShowcase from './use-cases/StepShowcase.jsx'
import ToolChips from './use-cases/ToolChips.jsx'
import PlanFit from './use-cases/PlanFit.jsx'
import UseCaseFaq from './use-cases/UseCaseFaq.jsx'
import RelatedUseCases from './use-cases/RelatedUseCases.jsx'
import UseCaseCta from './use-cases/UseCaseCta.jsx'
// The use case cards and the FAQ layout (landing-bottom.css), the Premium tag (landing.css).
import './landing/landing.css'
import './landing/landing-bottom.css'
import './use-cases/use-case-page.css'

// The 13 "Capann for …" pages (/use-cases/<slug>), one template for all of
// them. Every word and picture comes from content/use-cases/<slug>.json and
// scenes/<slug>/ (no page has markup or CSS of its own); the template's own
// copy is the section headings and the closing line. The build pre-renders
// each page to HTML (scripts/prerender.mjs), which main.jsx hydrates.

/** A use case page. `slug`: one of content/use-cases/_cards.json's. */
export default function UseCasePage({ slug }) {
  return (
    <LoadFailed>
      <Suspense fallback={<main className="ucp-wait" aria-busy="true" />}>
        <UseCaseContent slug={slug} />
      </Suspense>
    </LoadFailed>
  )
}

function UseCaseContent({ slug }) {
  const { page, scenes, related } = use(loadUseCase(slug))

  // Pre-rendered pages arrive with their title; this is for arriving from another page.
  useEffect(() => {
    document.title = page.pageTitle
  }, [page.pageTitle])

  return (
    <main>
      <UseCaseHero page={page} scenes={scenes} />
      <StepShowcase steps={page.steps} scenes={scenes.steps} />
      <ToolChips tools={page.tools} />
      <PlanFit free={page.free} premiumAdds={page.premiumAdds} />
      <UseCaseFaq faqs={page.faqs} />
      <RelatedUseCases related={related} />
      <UseCaseCta heading={page.ctaHeading} />
    </main>
  )
}

/**
 * The page's content is a chunk of its own; if it can't be fetched (offline,
 * or a tab left open across a deploy), say so and offer a fresh load of the
 * page, which arrives pre-rendered.
 */
class LoadFailed extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error) {
    console.warn('Capann: this use case page did not load', error)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="ucp-hero cp-col">
        <p className="ucp-lead">This page didn’t load.</p>
        <TextLink className="ucp-retry" href={window.location.href}>
          Try again
        </TextLink>
      </main>
    )
  }
}
