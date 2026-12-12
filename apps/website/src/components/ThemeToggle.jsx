import { useEffect, useState } from 'react'
import { Moon, Sun } from '@phosphor-icons/react'
import { currentTheme, onThemeChange, toggleTheme } from '../theme.js'

/** The sun/moon button in the nav: a sun while dark (switch to light), a moon while light. */
export default function ThemeToggle({ className = '' }) {
  const [theme, setTheme] = useState(currentTheme)

  // Another tab changed it: follow along.
  useEffect(() => onThemeChange(setTheme), [])

  const next = theme === 'dark' ? 'light' : 'dark'
  const Icon = theme === 'dark' ? Sun : Moon

  return (
    <button
      type="button"
      onClick={() => setTheme(toggleTheme())}
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
      className={`cp-icon-button ${className}`}
    >
      <Icon size={20} aria-hidden="true" />
    </button>
  )
}
