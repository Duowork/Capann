// Every link in the frame (nav, phone menu, footer), in one place.
// `section` links are home page sections (/#id); `to` links are routes.
// The playground (/playground) sits outside the frame and is linked from the footer and /samples.
import USE_CASE_CARDS from '../../content/use-cases/_cards.json'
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
  { label: 'Pricing', section: 'pricing' },
  { label: 'See it in action', to: TRY_IT_PATH },
  { label: 'Playground', to: 'playground' },
  { label: 'FAQ', section: 'faq' },
]

/** The "Capann for …" pages, in order (content/use-cases/_cards.json, which the rail shows too). */
export const USE_CASES = USE_CASE_CARDS.map(({ slug, title }) => ({ slug, label: title }))

export const toUseCase = (slug) => `/use-cases/${slug}`

/** Whether a frame link points at the page being shown (only routes can: sections never are current). A trailing slash doesn't count. */
export const isCurrentLink = (link, pathname) => Boolean(link.to) && link.to === pathname.replace(/(.)\/+$/, '$1')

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
    links: USE_CASES.map(({ slug, label }) => ({ label, to: toUseCase(slug) })),
  },
  {
    title: 'Help',
    links: [
      { label: 'FAQ', section: 'faq' },
      { label: 'Privacy', to: '/privacy' },
      { label: 'Email us', href: 'mailto:usecapann@gmail.com?subject=Feedback' },
    ],
  },
  {
    title: 'Duowork',
    links: [{ label: 'duowork.tech', href: 'https://duowork.tech', external: true }],
  },
]
