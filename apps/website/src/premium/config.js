// Capann Premium endpoints for the sign-in and link-recovery pages.
//
// Values come from local, gitignored Vite env files (`.env.development`,
// `.env.production`, `*.local`). Everything VITE_* ends up in the browser
// bundle. With no env file, the API defaults to production.

const env = import.meta.env

/** Worker API origin, without a trailing slash. */
export const API_URL = (env.VITE_CAPANN_API_URL || 'https://capann-api.usecapann.workers.dev').replace(/\/+$/, '')

/**
 * Extension IDs to look for: the Chrome Web Store ID plus any local unpacked
 * IDs. Each one must list this site's origin under `externally_connectable`
 * (the Premium build does).
 */
export const EXTENSION_IDS = (env.VITE_CAPANN_EXTENSION_IDS || '')
  .split(',')
  .map((id) => id.trim())
  .filter(Boolean)

/**
 * Whether Pay-per-day can be bought here. Off until Capann takes real payments
 * (live Bachs keys) and the Premium extension can be installed: before that,
 * the Pay button would sell something nobody can use.
 */
export const PAY_PER_DAY_OPEN = env.VITE_CAPANN_PAY_PER_DAY === 'on'

/**
 * Whether the monthly subscription can be bought here: `on`, like Pay-per-day
 * and for the same reasons. Anything else shows "Coming soon" instead. It only
 * covers this site's pricing: Capann's own Upgrade is in the Premium build.
 */
export const MONTHLY_OPEN = env.VITE_CAPANN_MONTHLY === 'on'

/**
 * Where "Install Capann Premium" points. Until the Web Store listing exists,
 * this falls back to the landing page's pricing section (an in-site path).
 */
export const INSTALL_URL = env.VITE_CAPANN_INSTALL_URL || ''
