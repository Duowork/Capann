import Accordion from '../../components/ui/Accordion.jsx'
import { Keys } from '../../components/ui/Content.jsx'
import TextLink from '../../components/ui/TextLink.jsx'
import { TRY_IT_PATH } from '../../components/frame/links.js'
import { useShortcutKeys } from '../../platform.js'

const CLEAR = ['Alt', 'Shift', 'C']

/** Alt + Shift + C, named as the visitor's computer names it. */
function ClearKeys() {
  return <Keys keys={useShortcutKeys(CLEAR)} size="inline" />
}

const QUESTIONS = [
  {
    id: 'free',
    title: 'Is Capann free?',
    content: 'Yes. Every annotation tool, the laser pointer, spotlight, and zoom lens, PNG and area screenshots, keyboard shortcuts, and tab recordings of up to 3 minutes, saved to your device, are free. Premium records for longer.',
  },
  {
    id: 'subscription',
    title: 'Is Premium a subscription?',
    content: 'Premium monthly is a $10 subscription. Pay-per-day gives you the same Premium for 2 to 30 days at $0.50 a day, with no subscription. Annotating, screenshots, and recordings of up to 3 minutes stay free either way.',
  },
  {
    id: 'cheaper',
    title: 'Which is cheaper, monthly or Pay-per-day?',
    content: 'Up to 20 days, Pay-per-day costs the same or less. From 21 days, Premium monthly at $10 is cheaper: 30 days by the day is $15.00.',
  },
  {
    id: 'cancel',
    title: 'How do I cancel Premium?',
    content: 'In Capann, open Settings and choose Cancel Premium. Monthly stays until the end of the month you paid for, and you aren’t charged again. Pay-per-day ends right away, and days left aren’t refunded. To switch from monthly to Pay-per-day, cancel first and buy days once the month ends.',
  },
  {
    id: 'links',
    title: 'How long do shared links last?',
    content: 'Seven days, then each link clears itself. Share a quick screenshot or recording and move on: nothing lingers, and there’s nothing to tidy up. Files you save to your device are yours to keep.',
  },
  {
    id: 'watch',
    title: 'Can other people open a shared screenshot or recording?',
    content: 'Yes. Anyone with the link can see the screenshot or watch the recording, without installing Capann or creating an account.',
  },
  {
    id: 'scroll',
    title: 'Do my annotations scroll with the page?',
    content: 'With Premium they do: each mark stays on what it points at. On the free plan, marks stay fixed on the screen while the page moves underneath.',
  },
  {
    id: 'page',
    title: 'Do my annotations change the web page?',
    content: 'No. They float above the page and disappear when you clear them.',
  },
  {
    id: 'persist',
    title: 'Will my annotations disappear if I switch tabs or refresh?',
    content: (
      <p className="cp-acc__answer">
        No. They stay on that tab through switches and reloads until you clear them, or press <ClearKeys />.
      </p>
    ),
  },
  {
    id: 'browsers',
    title: 'Which browsers does Capann work on?',
    content: 'Chromium browsers: Chrome, Edge, and Brave.',
  },
]

/**
 * "Questions": the heading, a link to the samples and a note on the left
 * (sticky from 900px while the questions scroll), the Accordion on the right.
 * Several answers can be open at once. The page's last section: the footer's
 * own gap is the space under it.
 */
export default function Faq() {
  return (
    <section className="cp-section" id="faq" aria-labelledby="faq-h">
      <div className="cp-col lp-faq">
        <div className="lp-faq__side">
          <h2 className="type-section-heading" id="faq-h">
            Questions
          </h2>
          <TextLink to={TRY_IT_PATH}>See it on a sample page</TextLink>
          <p className="lp-faq__note">Every keyboard shortcut is listed there too.</p>
        </div>
        <Accordion items={QUESTIONS} />
      </div>
    </section>
  )
}
