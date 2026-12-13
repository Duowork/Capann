import { useLocation } from 'react-router'
import { CheckCircle, PlusCircle } from '@phosphor-icons/react'
import Button from '../../components/ui/Button.jsx'
import TextLink from '../../components/ui/TextLink.jsx'
import { getCapannLink } from '../../components/frame/links.js'

/** "Free, or Premium?": what this job does free, and what Premium adds. */
export default function PlanFit({ free, premiumAdds }) {
  const { pathname } = useLocation()
  return (
    <section className="cp-section" aria-labelledby="ucp-fit-h">
      <div className="cp-col">
        <h2 className="type-section-heading" id="ucp-fit-h">
          Free, or Premium?
        </h2>
        <p className="ucp-sub">Most of this job is free. Premium is for when you want to send it on.</p>
        <div className="ucp-fit">
          <div className="ucp-fit__col">
            <h3 className="ucp-fit__h">Free</h3>
            <FitList items={free} icon={CheckCircle} />
            <div className="ucp-fit__foot">
              <Button {...getCapannLink(pathname)}>Get Capann free</Button>
            </div>
          </div>
          <div className="ucp-fit__col ucp-fit__col--premium">
            <h3 className="ucp-fit__h">Premium adds</h3>
            <FitList items={premiumAdds} icon={PlusCircle} />
            <div className="ucp-fit__foot">
              <TextLink to="/#premium">See Premium</TextLink>
              <TextLink variant="muted" to="/#pricing">
                See pricing
              </TextLink>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

function FitList({ items, icon: Icon }) {
  return (
    <ul className="ucp-fit__list">
      {items.map((item) => (
        <li key={item}>
          <Icon aria-hidden="true" />
          {item}
        </li>
      ))}
    </ul>
  )
}
