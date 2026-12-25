// Pre-renders the use case pages after the build (npm run build runs it).
//
// For each page in src/entry-server.jsx's PAGES, writes dist<path>.html, e.g.
// dist/use-cases/design-review.html: the built index.html with the page's
// markup in #root, and its own title, description, canonical URL, and Open
// Graph and X tags. GitHub Pages serves /use-cases/design-review from that file
// (status 200, readable without JS); main.jsx hydrates it. APP_PAGES get a plain
// copy of index.html, so their addresses are 200 too. Then removes
// dist-ssr/, the SSR build this script imports.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ssrDir = resolve(root, 'dist-ssr')
const { APP_PAGES, PAGES, render } = await import(pathToFileURL(resolve(ssrDir, 'entry-server.js')).href)
const template = await readFile(resolve(root, 'dist/index.html'), 'utf8')

const attr = (text) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** The site's address, from index.html's canonical link. */
const origin = new URL(/<link\s+rel="canonical"\s+href="([^"]+)"/.exec(template)?.[1] ?? fail('no canonical link')).origin

function fail(message) {
  throw new Error(`prerender: ${message} in dist/index.html`)
}

/** `html` with the one match of `pattern` (prefix, old value, suffix) given `value`. */
function set(html, pattern, value) {
  const matches = html.match(new RegExp(pattern.source, 'g'))?.length ?? 0
  if (matches !== 1) fail(`${matches} matches for ${pattern}`)
  return html.replace(pattern, (_, before, after) => `${before}${value}${after}`)
}

for (const { slug, path } of PAGES) {
  const { html, title, description } = await render(slug)
  const url = `${origin}${path}`
  let page = template
  page = set(page, /(<title>)[^<]*(<\/title>)/, attr(title))
  page = set(page, /(<meta\s+name="description"\s+content=")[^"]*(")/, attr(description))
  page = set(page, /(<link\s+rel="canonical"\s+href=")[^"]*(")/, attr(url))
  page = set(page, /(<meta\s+property="og:url"\s+content=")[^"]*(")/, attr(url))
  page = set(page, /(<meta\s+property="og:title"\s+content=")[^"]*(")/, attr(title))
  page = set(page, /(<meta\s+property="og:description"\s+content=")[^"]*(")/, attr(description))
  page = set(page, /(<meta\s+name="twitter:title"\s+content=")[^"]*(")/, attr(title))
  page = set(page, /(<meta\s+name="twitter:description"\s+content=")[^"]*(")/, attr(description))
  page = set(page, /(<div id="root">)(<\/div>)/, html)

  const file = resolve(root, `dist${path}.html`)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, page)
}

// The app's other pages: index.html under their own address, so GitHub Pages
// answers 200. The router draws them in the browser.
for (const { path, noindex } of APP_PAGES) {
  const url = `${origin}${path}`
  let page = set(template, /(<link\s+rel="canonical"\s+href=")[^"]*(")/, attr(url))
  page = set(page, /(<meta\s+property="og:url"\s+content=")[^"]*(")/, attr(url))
  if (noindex) page = set(page, /(<meta\s+name="robots"\s+content=")[^"]*(")/, 'noindex, nofollow')
  await writeFile(resolve(root, `dist${path}.html`), page)
}

await rm(ssrDir, { recursive: true, force: true })
console.log(`prerender: wrote ${PAGES.length} pages (${PAGES[0].path}.html …) and ${APP_PAGES.length} app pages`)
