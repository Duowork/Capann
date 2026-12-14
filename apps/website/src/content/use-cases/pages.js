// The use case pages' content: <slug>.json (the page) and scenes/<slug>/
// (hero-wide, hero-narrow, step-1 to step-4), as delivered by the design
// handoff. _cards.json is the 13 cards, in order, shared with the home page's
// rail and the footer. vite.config.js bundles each slug's JSON and scenes into
// one chunk (use-case-<slug>), so a page loads its own content and nothing else.
import CARDS from './_cards.json'
import { withPhotos } from './photos.js'

const PAGES = import.meta.glob(['./*.json', '!./_cards.json'], { import: 'default' })
const SCENES = import.meta.glob(['./scenes/*/hero-*.svg', './scenes/*/step-*.svg'], { query: '?raw', import: 'default' })

/** The 13 cards: slug, num ("03"), title, text and scene (its card.svg). */
export const USE_CASE_CARDS = CARDS

/** "13": how many use cases there are, as the pages write it. */
export const USE_CASE_TOTAL = String(CARDS.length).padStart(2, '0')

const cache = new Map()

/**
 * Everything one use case page shows: `page` (its JSON), `scenes` (heroWide,
 * heroNarrow and steps[], SVG markup with the photos' URLs) and `related` (the
 * three cards it links to, with their scenes).
 *
 * The promise is cached per slug and carries `status` and `value` once it
 * settles, so React's use() reads a loaded page without suspending (which is
 * how scripts/prerender.mjs renders it in one pass). A failed load is dropped
 * from the cache, so the next visit tries again.
 */
export function loadUseCase(slug) {
  let promise = cache.get(slug)
  if (!promise) {
    const loading = fetchUseCase(slug)
    promise = loading
    cache.set(slug, loading)
    loading.then(
      (value) => Object.assign(loading, { status: 'fulfilled', value }),
      (reason) => {
        Object.assign(loading, { status: 'rejected', reason })
        cache.delete(slug)
      },
    )
  }
  return promise
}

async function fetchUseCase(slug) {
  const folder = `./scenes/${slug}/`
  const scenePaths = Object.keys(SCENES).filter((path) => path.startsWith(folder))
  const [page, cards, ...svgs] = await Promise.all([
    PAGES[`./${slug}.json`](),
    import('./card-scenes.js'),
    ...scenePaths.map((path) => SCENES[path]()),
  ])
  const scenes = Object.fromEntries(scenePaths.map((path, index) => [path.slice(2), withPhotos(svgs[index])]))
  const scene = (path) => {
    if (!scenes[path]) throw new Error(`use case ${slug}: no scene ${path}`)
    return scenes[path]
  }

  return {
    page,
    scenes: {
      heroWide: scene(page.heroFigure.wide),
      heroNarrow: scene(page.heroFigure.narrow),
      steps: page.steps.map((_, index) => scene(`scenes/${slug}/step-${index + 1}.svg`)),
    },
    related: page.related.map((relatedSlug) => ({
      card: CARDS.find((card) => card.slug === relatedSlug),
      scene: cards.CARD_SCENES[relatedSlug],
    })),
  }
}
