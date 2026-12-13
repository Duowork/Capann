import { StrictMode } from 'react'
import { IconContext } from '@phosphor-icons/react'

// Phosphor icons are the fill weight everywhere. Without a size they are 1em,
// so the components' CSS sizes them with font-size, like an icon font.
const ICONS = { weight: 'fill', size: '1em' }

/**
 * What wraps the site in the browser (main.jsx) and when pages are
 * pre-rendered (entry-server.jsx): the two must match for hydration.
 */
export default function Root({ children }) {
  return (
    <StrictMode>
      <IconContext.Provider value={ICONS}>{children}</IconContext.Provider>
    </StrictMode>
  )
}
