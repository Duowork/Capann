import { useEffect, useState } from 'react'
import { Moon, Sun } from '@phosphor-icons/react'
import { currentTheme, onThemeChange, toggleTheme } from '../theme.js'
import IconButton from './ui/IconButton.jsx'

/**
 * The theme switch in the nav: a sun while dark, a moon while light. The label
 * names the action ("Switch to light mode"), not the state.
 */
export default function ThemeToggle({ className = '' }) {
  const [theme, setTheme] = useState(currentTheme)

  // Another tab changed it: follow along.
  useEffect(() => onThemeChange(setTheme), [])

  return (
    <IconButton
      label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      icon={theme === 'dark' ? Sun : Moon}
      onClick={() => setTheme(toggleTheme())}
      className={className}
    />
  )
}
