import { useEffect, useRef, useState } from 'react'
import { Briefcase, Buildings, ChalkboardTeacher, Headset, Kanban, Rocket } from '@phosphor-icons/react'
import Tabs, { TabPanel } from '../../components/ui/Tabs.jsx'
import TextLink from '../../components/ui/TextLink.jsx'
import { ProductShot } from '../../components/ui/Content.jsx'
import { toUseCase } from '../../components/frame/links.js'
import { prefersReducedMotion } from './motion.js'
import foundersPhoto from '../../assets/audiences/founders.webp'
import productPhoto from '../../assets/audiences/product.webp'
import consultantsPhoto from '../../assets/audiences/consultants.webp'
import educatorsPhoto from '../../assets/audiences/educators.webp'
import supportPhoto from '../../assets/audiences/support.webp'
import agenciesPhoto from '../../assets/audiences/agencies.webp'

// One tab per audience, each linking to its closest use case page. `src` is the
// audience's photo, cropped to 1600 × 885 (smaller originals keep their own
// size; the frame scales them), and `alt` describes it.
const AUDIENCES = [
  {
    id: 'founders',
    label: 'Founders',
    icon: Rocket,
    line: 'Record a product walkthrough once, and send the link to investors, early customers, and new hires.',
    useCase: 'sales-demos',
    link: 'See Capann for sales demos',
    src: foundersPhoto,
    alt: 'A smiling man in a white shirt in a bright office, with colleagues working behind him.',
  },
  {
    id: 'product',
    label: 'Product teams',
    icon: Kanban,
    line: 'Review a build together. Box what needs work and leave the comment right where it applies.',
    useCase: 'design-review',
    link: 'See Capann for design review',
    src: productPhoto,
    alt: 'Two colleagues on a sofa looking at a laptop, one pointing at the screen as she talks.',
  },
  {
    id: 'consultants',
    label: 'Consultants',
    icon: Briefcase,
    line: 'Audit a client’s product on the page itself, then hand over marked-up screenshots instead of a slide deck.',
    useCase: 'business-communication',
    link: 'See Capann for business communication',
    src: consultantsPhoto,
    alt: 'A consultant in a navy suit taking two clients through notes on a tablet.',
  },
  {
    id: 'educators',
    label: 'Educators and trainers',
    icon: ChalkboardTeacher,
    line: 'Point at the step that matters, keep the room’s eyes on it with the spotlight, and record the lesson as you give it.',
    useCase: 'e-learning',
    link: 'See Capann for e-learning',
    src: educatorsPhoto,
    alt: 'A teacher talking over a laptop, in front of a whiteboard of maths.',
  },
  {
    id: 'support',
    label: 'Customer support',
    icon: Headset,
    line: 'Show a customer exactly where to click, or record the fix once and send it to everyone who asks.',
    useCase: 'customer-support',
    link: 'See Capann for customer support',
    src: supportPhoto,
    alt: 'Support agents in headsets working at their desks.',
  },
  {
    id: 'agencies',
    label: 'Agencies',
    icon: Buildings,
    line: 'Collect client feedback on the live page, and send back styled screenshots and short recordings.',
    useCase: 'client-feedback',
    link: 'See Capann for client feedback',
    src: agenciesPhoto,
    alt: 'A team seen from above, around a table covered in marketing charts and laptops.',
  },
]

/**
 * "For anyone who explains things on a screen": Tabs for six audiences. The
 * panel holds the selected audience's shot, with its name, one line and a link
 * beside it (stacked under 900px). Switching cross-fades the shots in 200ms:
 * the new one fades in over the old one, which stays fully visible under it
 * until then, so the surface never shows through.
 *
 * The photos load once the panel is within a screen of the window, so they
 * don't take bandwidth from the hero reel; their frames keep the space.
 */
export default function AudiencePanel() {
  const [selected, setSelected] = useState(AUDIENCES[0].id)
  // The shot fading out under the new one.
  const [previous, setPrevious] = useState(null)
  const audience = AUDIENCES.find(({ id }) => id === selected)
  const Icon = audience.icon
  const shotsRef = useRef(null)
  const [near, setNear] = useState(false)

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        setNear(true)
        observer.disconnect()
      },
      { rootMargin: '100% 0px' },
    )
    observer.observe(shotsRef.current)
    return () => observer.disconnect()
  }, [])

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
    <section className="cp-section" aria-labelledby="aud-h">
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
          <div ref={shotsRef} className="lp-aud__shots">
            {AUDIENCES.map(({ id, src, alt }) => {
              const state = id === selected ? 'is-on' : id === previous ? 'is-prev' : ''
              return (
                <ProductShot key={id} className={state} aria-hidden={id !== selected}>
                  {near && <img src={src} alt={alt} width={1600} height={885} decoding="async" />}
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
            <TextLink to={toUseCase(audience.useCase)}>{audience.link}</TextLink>
          </div>
        </TabPanel>
      </div>
    </section>
  )
}
