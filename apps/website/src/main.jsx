import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { IconContext } from '@phosphor-icons/react'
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

// Phosphor icons are the fill weight everywhere. Without a size they are 1em,
// so the components' CSS sizes them with font-size, like an icon font.
const ICONS = { weight: 'fill', size: '1em' }

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <IconContext.Provider value={ICONS}>
      <App />
    </IconContext.Provider>
  </StrictMode>,
)
