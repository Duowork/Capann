import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The two font files nearly every page uses first (Sora 300 for copy, 500 for
// headings and buttons, Latin), preloaded so text doesn't wait on the CSS.
const PRELOADED_FONTS = ['sora-latin-300-normal', 'sora-latin-500-normal']

/** Adds a <link rel="preload"> for each of `names` to the built index.html. */
function preloadFonts(names) {
  let base = '/'
  return {
    name: 'capann-preload-fonts',
    apply: 'build',
    configResolved(config) {
      base = config.base
    },
    transformIndexHtml: {
      order: 'post',
      handler(_html, { bundle }) {
        const files = Object.keys(bundle ?? {})
        return names.map((name) => {
          const file = files.find((path) => path.endsWith('.woff2') && path.split('/').pop().startsWith(`${name}-`))
          // Fail loudly: a renamed font file would otherwise drop the preload silently.
          if (!file) throw new Error(`preloadFonts: no built file for ${name}`)
          return {
            tag: 'link',
            attrs: { rel: 'preload', href: `${base}${file}`, as: 'font', type: 'font/woff2', crossorigin: '' },
            injectTo: 'head',
          }
        })
      },
    },
  }
}

/**
 * One chunk per use case page (`use-case-<slug>`): its JSON and its hero and
 * step scenes (src/content/use-cases/). The pages load them lazily, so
 * without this each file would be a chunk of its own.
 */
function useCaseChunk(id) {
  const match = /\/content\/use-cases\/(?:([a-z-]+)\.json|scenes\/([a-z-]+)\/(?:hero|step)-[a-z0-9-]+\.svg)/.exec(id)
  return match ? `use-case-${match[1] ?? match[2]}` : null
}

// https://vite.dev/config/
export default defineConfig(({ isSsrBuild }) => ({
  base: '/',
  plugins: [react(), tailwindcss(), preloadFonts(PRELOADED_FONTS)],
  // The SSR build (src/entry-server.jsx, for scripts/prerender.mjs) is one file Node runs once.
  build: isSsrBuild ? {} : { rolldownOptions: { output: { codeSplitting: { groups: [{ name: useCaseChunk }] } } } },
  // The footer's copyright year: the year the site was built.
  define: { 'import.meta.env.BUILD_YEAR': JSON.stringify(String(new Date().getFullYear())) },
  // The local Worker's CORS and the extension's externally_connectable origin
  // check both expect http://localhost:5173, so fail rather than drift to 5174.
  server: { port: 5173, strictPort: true },
}))
