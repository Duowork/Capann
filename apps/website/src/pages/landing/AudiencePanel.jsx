import { useEffect, useState } from 'react'
import { Briefcase, Buildings, ChalkboardTeacher, Headset, Kanban, Rocket } from '@phosphor-icons/react'
import Tabs, { TabPanel } from '../../components/ui/Tabs.jsx'
import TextLink from '../../components/ui/TextLink.jsx'
import { ProductShot, ShotPlaceholder } from '../../components/ui/Content.jsx'
import { useCasePath } from '../../components/frame/links.js'
import { prefersReducedMotion } from './motion.js'

// One tab per audience, each linking to its closest use case page. `shot` is
// the picture's description from the brief: the placeholder shows it until the
// real 1600 × 885 picture exists. To swap one in, import the file and set
// `src` (the description becomes its alt).
const AUDIENCES = [
  {
    id: 'founders',
    label: 'Founders',
    icon: Rocket,
    line: 'Record a product walkthrough once, and send the link to investors, early customers, and new hires.',
    useCase: 'sales-demos',
    link: 'See Capann for sales demos',
    shot: 'Capann’s Record panel over a product dashboard, saying Link copied, with the recording’s link below it.',
    src: null,
  },
  {
    id: 'product',
    label: 'Product teams',
    icon: Kanban,
    line: 'Review a build together. Box what needs work and leave the comment right where it applies.',
    useCase: 'design-review',
    link: 'See Capann for design review',
    shot: 'A checkout page in review: the payment preview boxed in red, a highlighted subtitle, and a comment asking whether the total can sit next to the Pay button.',
    src: null,
  },
  {
    id: 'consultants',
    label: 'Consultants',
    icon: Briefcase,
    line: 'Audit a client’s product on the page itself, then hand over marked-up screenshots instead of a slide deck.',
    useCase: 'business-communication',
    link: 'See Capann for business communication',
    shot: 'A billing form under audit, with comments asking for clearer error copy and pointing out two buttons that both look primary.',
    src: null,
  },
  {
    id: 'educators',
    label: 'Educators and trainers',
    icon: ChalkboardTeacher,
    line: 'Point at the step that matters, keep the room’s eyes on it with the spotlight, and record the lesson as you give it.',
    useCase: 'e-learning',
    link: 'See Capann for e-learning',
    shot: 'A coffee lesson with the first step circled, a comment saying start with step 1, and the temperature highlighted.',
    src: null,
  },
  {
    id: 'support',
    label: 'Customer support',
    icon: Headset,
    line: 'Show a customer exactly where to click, or record the fix once and send it to everyone who asks.',
    useCase: 'customer-support',
    link: 'See Capann for customer support',
    shot: 'A payment form with the Pay button circled in green and a comment telling the customer to enter the new card, then press Pay.',
    src: null,
  },
  {
    id: 'agencies',
    label: 'Agencies',
    icon: Buildings,
    line: 'Collect client feedback on the live page, and send back styled screenshots and short recordings.',
    useCase: 'client-feedback',
    link: 'See Capann for client feedback',
    shot: 'A client’s lesson page with client feedback: a comment on the long title, and the step buttons boxed with a request to make them clickable.',
    src: null,
  },
]

/**
 * "For anyone who explains things on a screen": Tabs for six audiences. The
 * panel holds the selected audience's shot, with its name, one line and a link
 * beside it (stacked under 900px). Switching cross-fades the shots in 200ms:
 * the new one fades in over the old one, which stays fully visible under it
 * until then, so the surface never shows through.
 *
 * `#use-cases` is here until Phase 4's use case rail takes it.
 */
export default function AudiencePanel() {
  const [selected, setSelected] = useState(AUDIENCES[0].id)
  // The shot fading out under the new one.
  const [previous, setPrevious] = useState(null)
  const audience = AUDIENCES.find(({ id }) => id === selected)
  const Icon = audience.icon

  useEffect(() => {
    if (!previous) return undefined
    const timer = setTimeout(() => setPrevious(null), 220)
    return () => clearTimeout(timer)
  }, [previous])

  function select(id) {
    if (id === selected) return
    setPrevious(prefersReducedMotion() ? null : selected)
    setSelected(id)
  }

  return (
    <section id="use-cases" className="cp-section" aria-labelledby="aud-h">
      <div className="cp-col">
        <h2 id="aud-h" className="type-section-heading lp-h2">
          For anyone who explains things on a screen
        </h2>
        <Tabs
          label="Who it’s for"
          idPrefix="aud"
          tabs={AUDIENCES}
          selected={selected}
          onSelect={select}
          className="lp-aud-tabs"
        />
        <TabPanel idPrefix="aud" tabId={selected} className="lp-aud">
          <div className="lp-aud__shots">
            {AUDIENCES.map(({ id, label, shot, src }) => {
              const state = id === selected ? 'is-on' : id === previous ? 'is-prev' : ''
              return (
                <ProductShot key={id} className={state} aria-hidden={id !== selected}>
                  {src ? (
                    <img src={src} alt={shot} width={1600} height={885} loading="lazy" decoding="async" />
                  ) : (
                    <ShotPlaceholder size={`${label} shot · 1600 × 885`} description={shot} />
                  )}
                </ProductShot>
              )
            })}
          </div>
          <div>
            <p className="lp-aud__name">
              <Icon aria-hidden="true" />
              {audience.label}
            </p>
            <p className="lp-aud__text">{audience.line}</p>
            <TextLink to={useCasePath(audience.useCase)}>{audience.link}</TextLink>
          </div>
        </TabPanel>
      </div>
    </section>
  )
}
