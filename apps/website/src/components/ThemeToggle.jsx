import { useSyncExternalStore } from 'react'
import { Moon, Sun } from '@phosphor-icons/react'
import { currentTheme, subscribeTheme, toggleTheme } from '../theme.js'
import IconButton from './ui/IconButton.jsx'

/** Pre-rendered pages are written in the default theme. */
const serverTheme = () => 'light'

/**
 * The theme switch in the nav: a sun while dark, a moon while light. The label
 * names the action ("Switch to light mode"), not the state. Both icons are
 * drawn and the page's theme shows one (components.css), so a pre-rendered
 * page shows the right one before it hydrates.
 */
export default function ThemeToggle({ className = '' }) {
  const theme = useSyncExternalStore(subscribeTheme, currentTheme, serverTheme)

  return (
    <IconButton label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} onClick={toggleTheme} className={className}>
      <Sun aria-hidden="true" className="cp-theme-sun" />
      <Moon aria-hidden="true" className="cp-theme-moon" />
    </IconButton>
  )
}
