import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'
import HeroIntro from './landing/HeroIntro.jsx'
import Statement from './landing/Statement.jsx'
import AudiencePanel from './landing/AudiencePanel.jsx'
import FeatureDeck from './landing/FeatureDeck.jsx'
import UseCaseRail from './landing/UseCaseRail.jsx'
import PremiumPanel from './landing/PremiumPanel.jsx'
import Pricing from './landing/Pricing.jsx'
import Faq from './landing/Faq.jsx'
import './landing/landing.css'
import './landing/landing-bottom.css'

// The home page, in ./landing/ (styles: ./landing/landing.css for the top
// half, ./landing/landing-bottom.css for the rest). Design rules for this page
// live in .agents/skills/ai-slop-design and the "Design approach" in
// apps/website/AGENTS.md: headings without labels above them, one colour per
// heading, one set of cards (pricing), buttons only in the header, hero, and
// plans, Phosphor icons in the fill weight, and animation only where it
// explains something. Agreed exception: the tilted illustrations in
// "Why go Premium?".

export default function LandingPage() {
  const { hash } = useLocation()
  // The hash this page mounted with (arriving from another page at /#section).
  const arrivalHash = useRef(hash)

  useEffect(() => {
    document.title = 'Capann: show, don’t tell'
  }, [])

  // The section only exists once this page has rendered, so scroll to it
  // here, once. In-page links after that are the browser's to handle.
  useEffect(() => {
    const target = arrivalHash.current
    if (!target) return undefined
    const frame = requestAnimationFrame(() => document.getElementById(target.slice(1))?.scrollIntoView())
    return () => cancelAnimationFrame(frame)
  }, [])

  return (
    <main>
      <HeroIntro />
      <Statement />
      <AudiencePanel />
      <FeatureDeck />
      <UseCaseRail />
      <PremiumPanel />
      <Pricing />
      <Faq />
    </main>
  )
}
