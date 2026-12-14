import { Keys } from '../../components/ui/Content.jsx'
import { useShortcutKeys } from '../../platform.js'

const SHORTCUTS = [
  { keys: ['Alt', 'Shift', 'S'], action: 'Open Capann', recording: 'While recording: Stop and save' },
  { keys: ['Alt', 'Shift', 'T'], action: 'Next tool', recording: 'While recording: Pause or resume' },
  { keys: ['Alt', 'Shift', 'C'], action: 'Clear the tab’s marks', recording: 'While recording: Discard the recording' },
  { keys: ['Esc'], action: 'Stop drawing, keep the marks', recording: 'Cancels a comment or text you’re typing' },
]

const PANEL_KEYS = [
  { keys: ['Ctrl', 'D'], label: 'Duplicate' },
  { keys: ['Delete'], label: 'Delete' },
  { keys: ['Enter'], label: 'Send a comment' },
  { keys: ['Shift', 'Enter'], label: 'New line' },
]

/** "Keyboard shortcuts": the extension's shortcuts in four columns, then the keys that work in the panel, named for the visitor's computer. */
export default function ShortcutColumns() {
  return (
    <section className="pg-try" id="shortcuts" aria-labelledby="keys-h">
      <h2 className="type-section-heading" id="keys-h">
        Keyboard shortcuts
      </h2>
      <ul className="lp-kc">
        {SHORTCUTS.map(({ keys, action, recording }) => (
          <li key={action}>
            <PlatformKeys keys={keys} />
            <span className="lp-kc__a">{action}</span>
            <span className="lp-kc__b">{recording}</span>
          </li>
        ))}
      </ul>
      <div className="lp-pk">
        <span className="lp-pk__h">In the panel</span>
        {PANEL_KEYS.map(({ keys, label }) => (
          <span key={label} className="lp-pk__g">
            <PlatformKeys keys={keys} size="md" />
            {label}
          </span>
        ))}
      </div>
    </section>
  )
}

function PlatformKeys({ keys, size }) {
  return <Keys keys={useShortcutKeys(keys)} size={size} />
}
