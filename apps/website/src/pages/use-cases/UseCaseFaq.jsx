import Accordion from '../../components/ui/Accordion.jsx'
import TextLink from '../../components/ui/TextLink.jsx'

/**
 * The page's own questions, laid out as the home page's FAQ (`lp-faq`), with
 * a link to the rest. Several answers can be open at once.
 */
export default function UseCaseFaq({ faqs }) {
  const items = faqs.map((faq) => ({ id: faq.q, title: faq.q, content: faq.a }))
  return (
    <section className="cp-section" aria-labelledby="faq-h">
      <div className="cp-col lp-faq">
        <div className="lp-faq__side">
          <h2 className="type-section-heading" id="faq-h">
            Questions
          </h2>
          <TextLink to="/#faq">More questions about Capann</TextLink>
        </div>
        <Accordion items={items} />
      </div>
    </section>
  )
}
