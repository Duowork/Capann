import { createRoot, hydrateRoot } from 'react-dom/client'
// Self-hosted fonts (font-display: swap). Sora for everything people read; 600
// and 700 only inside drawn product scenes. Big Shoulders Display only for the
// wordmark (800) and the landing hero (700). vite.config.js preloads Sora 300
// and 500.
import '@fontsource/sora/300'
import '@fontsource/sora/400'
import '@fontsource/sora/500'
import '@fontsource/sora/600'
import '@fontsource/sora/700'
import '@fontsource/big-shoulders-display/700'
import '@fontsource/big-shoulders-display/800'
import './index.css'
import App from './App.jsx'
import Root from './Root.jsx'

// Pre-rendered pages (the use case pages, scripts/prerender.mjs) arrive with
// their markup: React takes it over. Every other page starts empty.
const container = document.getElementById('root')
const prerendered = container.hasChildNodes()
const site = (
  <Root>
    <App prerendered={prerendered} />
  </Root>
)

if (prerendered) hydrateRoot(container, site)
else createRoot(container).render(site)
