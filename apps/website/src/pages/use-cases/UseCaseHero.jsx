import { Link, useLocation } from 'react-router'
import Button from '../../components/ui/Button.jsx'
import TextLink from '../../components/ui/TextLink.jsx'
import { TRY_IT_PATH, getCapannLink } from '../../components/frame/links.js'
import { USE_CASE_TOTAL } from '../../content/use-cases/pages.js'
import DrawnScene from './DrawnScene.jsx'

/** "Get Capann free" and "See it on a sample page": under the hero's lead and in the closing band. */
export function UseCaseActions() {
  const { pathname } = useLocation()
  return (
    <div className="ucp-actions">
      <Button {...getCapannLink(pathname)}>Get Capann free</Button>
      <TextLink to={TRY_IT_PATH}>See it on a sample page</TextLink>
    </div>
  )
}

/**
 * The top of a use case page: the breadcrumb (Use cases › name), "03 / 13",
 * the h1, the lead and the actions, then the scene with its caption. The wide
 * scene shows from 900px, the narrow one below.
 */
export default function UseCaseHero({ page, scenes }) {
  return (
    <section className="ucp-hero cp-col" aria-labelledby="ucp-h1">
      <nav aria-label="Breadcrumb">
        <ol className="ucp-crumb">
          <li>
            <Link to="/#use-cases">Use cases</Link>
          </li>
          <li>
            <span aria-current="page">{page.name}</span>
          </li>
        </ol>
      </nav>
      <div className="ucp-head">
        <div>
          <span className="ucp-num" aria-hidden="true">
            {String(page.order).padStart(2, '0')} / {USE_CASE_TOTAL}
          </span>
          <h1 className="type-page-title ucp-h1" id="ucp-h1">
            {page.h1}
          </h1>
        </div>
        <div>
          <p className="ucp-lead">{page.lead}</p>
          <UseCaseActions />
        </div>
      </div>
      <figure className="ucp-show">
        <DrawnScene className="ucp-show__frame ucp-show__wide" svg={scenes.heroWide} />
        <DrawnScene className="ucp-show__frame ucp-show__narrow" svg={scenes.heroNarrow} />
        <figcaption>{page.heroCaption}</figcaption>
      </figure>
    </section>
  )
}
