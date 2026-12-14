import TextLink from '../../components/ui/TextLink.jsx'
import UseCaseCard from '../../components/UseCaseCard.jsx'
import { USE_CASE_CARDS } from '../../content/use-cases/pages.js'

/** "More ways to use Capann": the page's three related use cases as cards, their marks already drawn. */
export default function RelatedUseCases({ related }) {
  return (
    <section className="cp-section" aria-labelledby="ucp-rel-h">
      <div className="cp-col">
        <div className="ucp-sh">
          <h2 className="type-section-heading" id="ucp-rel-h">
            More ways to use Capann
          </h2>
          <TextLink to="/#use-cases">All {USE_CASE_CARDS.length} use cases</TextLink>
        </div>
        <div className="ucp-rel">
          {related.map(({ card, scene }) => (
            <UseCaseCard key={card.slug} card={card} scene={scene} drawn />
          ))}
        </div>
      </div>
    </section>
  )
}
