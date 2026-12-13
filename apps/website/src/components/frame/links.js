// Every link in the frame (nav, phone menu, footer), in one place.
// `section` links are home page sections (/#id); `to` links are routes.
// Routes that don't exist yet (/samples, /use-cases/…) arrive in later phases.
import { INSTALL_URL } from '../../premium/config.js'

/** Where "Try it" goes: the samples page (the blank playground is linked from there and the footer). */
export const TRY_IT_PATH = '/samples'

/** The Chrome Web Store listing (VITE_CAPANN_INSTALL_URL). Empty until the listing exists. */
export const CHROME_WEB_STORE_URL = INSTALL_URL

/** Where "Get Capann free" goes until the Web Store listing exists. */
const GET_CAPANN_SECTION = 'pricing'

/**
 * The link props for every "Get Capann free" (nav, phone menu, hero, the Free
 * plan): the store listing, or until it exists the pricing section, in-page on
 * the home page (`pathname` is the current page's).
 */
export function getCapannLink(pathname) {
  if (CHROME_WEB_STORE_URL) return { href: CHROME_WEB_STORE_URL }
  return pathname === '/' ? { href: `#${GET_CAPANN_SECTION}` } : { to: `/#${GET_CAPANN_SECTION}` }
}

export const NAV_LINKS = [
  { label: 'Features', section: 'features' },
  { label: 'Use cases', section: 'use-cases' },
  { label: 'Premium', section: 'premium' },
  { label: 'Pricing', section: 'pricing' },
  { label: 'FAQ', section: 'faq' },
  { label: 'Try it', to: TRY_IT_PATH },
]

/** The "Capann for …" pages, in the footer's order. */
export const USE_CASES = [
  { slug: 'business-communication', label: 'Business communication' },
  { slug: 'customer-support', label: 'Customer support' },
  { slug: 'design-review', label: 'Design review' },
  { slug: 'product-onboarding', label: 'Product onboarding' },
  { slug: 'remote-work', label: 'Remote work' },
  { slug: 'e-learning', label: 'E-learning' },
  { slug: 'screen-recording', label: 'Screen recording' },
  { slug: 'project-management', label: 'Project management' },
  { slug: 'sales-demos', label: 'Sales demos' },
  { slug: 'bug-reporting-and-qa', label: 'Bug reporting and QA' },
  { slug: 'client-feedback', label: 'Client feedback' },
  { slug: 'presentations-and-webinars', label: 'Presentations and webinars' },
  { slug: 'how-to-guides-and-docs', label: 'How-to guides and docs' },
]

export const useCasePath = (slug) => `/use-cases/${slug}`

/** Whether a frame link points at the page being shown (only routes can: sections never are current). */
export const isCurrentLink = (link, pathname) => Boolean(link.to) && link.to === pathname

export const FOOTER_COLUMNS = [
  {
    title: 'Product',
    links: [
      { label: 'Features', section: 'features' },
      { label: 'Premium', section: 'premium' },
      { label: 'Pricing', section: 'pricing' },
      { label: 'Playground', to: '/playground' },
      { label: 'Samples', to: '/samples' },
    ],
  },
  {
    title: 'Use cases',
    wide: true,
    links: USE_CASES.map(({ slug, label }) => ({ label, to: useCasePath(slug) })),
  },
  {
    title: 'Help',
    links: [
      { label: 'FAQ', section: 'faq' },
      { label: 'Privacy', to: '/privacy' },
    ],
  },
  {
    title: 'Duowork',
    links: [{ label: 'duowork.tech', href: 'https://duowork.tech', external: true }],
  },
]
