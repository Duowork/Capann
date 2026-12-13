import { Link } from 'react-router'
import { ArrowRight } from '@phosphor-icons/react'
import { useCasePath } from './frame/links.js'

/**
 * One use case card (`uc-card`, styled in pages/landing/landing-bottom.css):
 * its scene, then the number, name, line and "Explore". The whole card is one
 * link to the use case's page. Used by the home page's rail and by each use
 * case page's related cards.
 *
 * `card`: an entry of content/use-cases/_cards.json. `scene`: its card.svg
 * markup (content/use-cases/card-scenes.js), or nothing until it has loaded.
 * `drawn`: the scene's marks are drawn (they draw in when it turns on).
 */
export default function UseCaseCard({ card, scene, drawn = false, cardRef }) {
  return (
    <Link ref={cardRef} to={useCasePath(card.slug)} className={drawn ? 'uc-card is-drawn' : 'uc-card'}>
      <div className="uc-scene" dangerouslySetInnerHTML={scene ? { __html: scene } : undefined} />
      <div className="uc-body">
        <div className="uc-head">
          <span className="uc-num" aria-hidden="true">
            {card.num}
          </span>
          <h3 className="uc-title">{card.title}</h3>
        </div>
        <p className="uc-text">{card.text}</p>
        <span className="uc-go">
          Explore
          <ArrowRight aria-hidden="true" />
        </span>
      </div>
    </Link>
  )
}
