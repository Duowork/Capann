// The site's theme. Light, the warm paper theme, is the default; dark is the
// one a visitor picks. The choice is stored per browser under THEME_KEY, and the
// visitor's OS setting is not followed. `data-theme` on <html> is always
// "dark" or "light". The inline script in index.html applies a saved choice
// before the first paint (no flash): keep its key and colours in step.

export const THEME_KEY = 'capann-theme'
const THEME_COLOR = { dark: '#141417', light: '#F6F5F2' }

/** @returns {'dark' | 'light'} */
export function currentTheme() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

const listeners = new Set()

function applyTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light'
  document.documentElement.dataset.theme = next
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[next])
  listeners.forEach((listener) => listener())
  return next
}

/** Shows `theme` and remembers it in this browser. */
export function setTheme(theme) {
  const next = applyTheme(theme)
  try {
    window.localStorage.setItem(THEME_KEY, next)
  } catch {
    // Storage can be unavailable (private modes): the theme still applies to this page.
  }
  return next
}

/** Switches between dark and light; returns the theme now showing. */
export function toggleTheme() {
  return setTheme(currentTheme() === 'dark' ? 'light' : 'dark')
}

/**
 * Calls `listener` whenever the theme changes: switched on this page, or
 * picked in another tab (which this page then follows). For
 * useSyncExternalStore; returns the unsubscribe function.
 */
export function subscribeTheme(listener) {
  const onStorage = (event) => {
    if (event.key === THEME_KEY) applyTheme(event.newValue)
  }
  listeners.add(listener)
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}
