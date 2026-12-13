// Renders a use case page to HTML at build time (scripts/prerender.mjs runs
// this after the SSR build: `vite build --ssr src/entry-server.jsx`). The tree
// is the browser's (Root, a router, SiteRoutes) so main.jsx can hydrate it.
import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import Root from './Root.jsx'
import { SiteRoutes } from './App.jsx'
import { BASENAME } from './basename.js'
import { USE_CASES, toUseCase } from './components/frame/links.js'
import { loadUseCase } from './content/use-cases/pages.js'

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
