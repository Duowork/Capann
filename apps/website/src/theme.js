// The site's theme. Dark is the default; light is the warm paper theme a
// visitor picks. The choice is stored per browser under THEME_KEY, and the
// visitor's OS setting is not followed. `data-theme` on <html> is always
// "dark" or "light". The inline script in index.html applies a saved choice
// before the first paint (no flash): keep its key and colours in step.

export const THEME_KEY = 'capann-theme'
const THEME_COLOR = { dark: '#141417', light: '#F6F5F2' }

/** @returns {'dark' | 'light'} */
export function currentTheme() {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
}

function applyTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark'
  document.documentElement.dataset.theme = next
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[next])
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

/** Follows a theme picked in another tab. Returns the unsubscribe function. */
export function onThemeChange(listener) {
  const onStorage = (event) => {
    if (event.key !== THEME_KEY) return
    listener(applyTheme(event.newValue))
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}
