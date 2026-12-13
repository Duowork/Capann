import Accordion from '../../components/ui/Accordion.jsx'
import { Keys } from '../../components/ui/Content.jsx'
import TextLink from '../../components/ui/TextLink.jsx'
import { TRY_IT_PATH } from '../../components/frame/links.js'

// Chrome shows the extension's Alt shortcuts as Option on a Mac.
const IS_MAC = /Mac|iPhone|iPad/.test(navigator.userAgentData?.platform || navigator.platform || navigator.userAgent)
const CLEAR_KEYS = IS_MAC ? ['⌥ Option', '⇧ Shift', 'C'] : ['Alt', 'Shift', 'C']

const QUESTIONS = [
  {
    id: 'free',
    title: 'Is Capann free?',
    content: 'Yes. Every annotation tool, the laser pointer, spotlight, and zoom lens, PNG and area screenshots, keyboard shortcuts, and recording the tab to your device are free.',
  },
  {
    id: 'subscription',
    title: 'Is Premium a subscription?',
    content: 'Premium monthly is a $10 subscription. Pay-per-day gives you the same Premium for 2 to 30 days at $0.50 a day, with no subscription. Annotating, screenshots, and recording stay free either way.',
  },
  {
    id: 'cheaper',
    title: 'Which is cheaper, monthly or Pay-per-day?',
    content: 'Up to 20 days, Pay-per-day costs the same or less. From 21 days, Premium monthly at $10 is cheaper: 30 days by the day is $15.00.',
  },
  {
    id: 'links',
    title: 'How long do shared links last?',
    content: 'Seven days. Video files you save to your device never expire.',
  },
  {
    id: 'watch',
    title: 'Can other people watch a shared recording?',
    content: 'Yes. Anyone with the link can watch, without installing Capann or creating an account.',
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
        No. They stay on that tab through switches and reloads until you clear them, or press <Keys keys={CLEAR_KEYS} size="inline" />.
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
          <TextLink to={TRY_IT_PATH}>Or try every tool on a sample page</TextLink>
          <p className="lp-faq__note">Every keyboard shortcut is listed there too.</p>
        </div>
        <Accordion items={QUESTIONS} />
      </div>
    </section>
  )
}
