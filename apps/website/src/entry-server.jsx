// Renders a use case page to HTML at build time (scripts/prerender.mjs runs
// this after the SSR build: `vite build --ssr src/entry-server.jsx`). The tree
// is the browser's (Root, a router, SiteRoutes) so main.jsx can hydrate it.
import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { UPGRADED_PATH, WEBSITE_PATHS } from '@capann/contract'
import Root from './Root.jsx'
import { SiteRoutes } from './App.jsx'
import { BASENAME } from './basename.js'
import { USE_CASES, toUseCase } from './components/frame/links.js'
import { loadUseCase } from './content/use-cases/pages.js'

/**
 * The other pages with an address of their own. They aren't pre-rendered, but
 * each gets a file too, so opening or reloading one is a 200 instead of
 * GitHub Pages' 404. `noindex`: pages reached from an email or checkout.
 */
export const APP_PAGES = [
  { path: '/samples' },
  { path: '/privacy' },
  { path: '/playground' },
  { path: WEBSITE_PATHS.login, noindex: true },
  { path: WEBSITE_PATHS.links, noindex: true },
  { path: UPGRADED_PATH, noindex: true },
]

/** Every pre-rendered page: its path, and the slug it shows. */
export const PAGES = USE_CASES.map(({ slug }) => ({ slug, path: toUseCase(slug) }))

/**
 * One use case page: `html` (what goes in #root), and `title` and
 * `description` for its <head>. Loads the page's content first, so it renders
 * in one pass with nothing left suspended.
 */
export async function render(slug) {
  const { page } = await loadUseCase(slug)
  const html = renderToString(
    <Root>
      <StaticRouter location={toUseCase(slug)} basename={BASENAME}>
        <SiteRoutes prerendered />
      </StaticRouter>
    </Root>,
  )
  if (!html.includes('id="ucp-h1"')) throw new Error(`prerender: ${slug} rendered without its page`)
  return { html, title: page.pageTitle, description: page.lead }
}
