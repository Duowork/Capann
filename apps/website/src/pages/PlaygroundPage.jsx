import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { Monitor } from '@phosphor-icons/react'
import TextLink from '../components/ui/TextLink.jsx'
import { Keys } from '../components/ui/Content.jsx'
import { getCapannLink, TRY_IT_PATH } from '../components/frame/links.js'
import { useShortcutKeys } from '../platform.js'
import './playground/playground.css'

// /playground: a blank page to draw on with the installed extension, outside
// the site's frame. The background is the one control; it is remembered in
// this browser and is separate from the site's light and dark theme.

const MATERIALS = [
  { id: 'paper', name: 'Paper', theme: 'light' },
  { id: 'vellum', name: 'Vellum', theme: 'light' },
  { id: 'blueprint', name: 'Blueprint', theme: 'dark' },
  { id: 'chalkboard', name: 'Chalkboard', theme: 'dark' },
  { id: 'ink', name: 'Ink', theme: 'dark' },
]
const STORAGE_KEY = 'capann-playground-background'

function savedMaterial() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    return MATERIALS.some(({ id }) => id === saved) ? saved : MATERIALS[0].id
  } catch {
    return MATERIALS[0].id
  }
}

export default function PlaygroundPage() {
  const { pathname } = useLocation()
  const openKeys = useShortcutKeys(['Alt', 'Shift', 'S'])
  const clearKeys = useShortcutKeys(['Alt', 'Shift', 'C'])
  const [material, setMaterial] = useState(savedMaterial)
  const [announcement, setAnnouncement] = useState('')

  const index = MATERIALS.findIndex(({ id }) => id === material)
  const current = MATERIALS[index]
  const next = MATERIALS[(index + 1) % MATERIALS.length]

  useEffect(() => {
    document.title = 'Capann playground'
  }, [])

  function switchBackground() {
    try {
      window.localStorage.setItem(STORAGE_KEY, next.id)
    } catch {
      // Private windows can refuse storage; the background still changes for this visit.
    }
    setMaterial(next.id)
    setAnnouncement(`Background: ${next.name}`)
  }

  return (
    <main className="pgb" data-material={current.id} data-theme={current.theme}>
      <h1 className="cp-sr">Capann playground</h1>
      <div className="pgb-top">
        <TextLink variant="muted" className="pgb-back" to="/">
          Back to site
        </TextLink>
      </div>

      <div className="pgb-hint">
        <p>
          Click the Capann icon in your browser’s toolbar, or press <Keys keys={openKeys} size="inline" />. Then draw anywhere on this page.
        </p>
        <p>
          <Keys keys={clearKeys} size="inline" /> clears it. Your marks stay on this tab until you clear them or close the browser.
        </p>
        <p>To record it, choose Record in Capann and turn on Mark screen.</p>
        <p>
          No Capann yet? <TextLink {...getCapannLink(pathname)}>Get Capann free</TextLink>
        </p>
      </div>

      <div className="pgb-phone" role="note">
        <Monitor aria-hidden="true" />
        <h2>Best on a desktop</h2>
        <p>The playground is a blank page for drawing with the Capann browser extension. Open it on a desktop browser with Capann installed.</p>
      </div>

      <div className="pgb-end">
        <TextLink to={TRY_IT_PATH}>See a sample page</TextLink>
        <button className="cp-quiet pgb-bg" type="button" aria-label={`Background: ${current.name}. Switch to ${next.name}.`} onClick={switchBackground}>
          <span className="pgb-bg__sw" data-material={current.id} aria-hidden="true" />
          <span className="cp-quiet__label">{current.name}</span>
        </button>
      </div>
      <p className="cp-sr" aria-live="polite">
        {announcement}
      </p>
    </main>
  )
}
