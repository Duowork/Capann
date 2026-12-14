import { useSyncExternalStore } from 'react'

// Keys as a Mac names them (Chrome shows the extension's Alt shortcuts as Option). Esc is Esc everywhere.
const MAC_KEYS = { Alt: '⌥ Option', Shift: '⇧ Shift', Ctrl: '⌘ Cmd', Enter: '↩ Return', Delete: '⌫ Delete' }

// Chrome reports "macOS" (userAgentData), older browsers "MacIntel" (platform): match either case.
const isMac = () => /mac|iphone|ipad/i.test(navigator.userAgentData?.platform || navigator.platform || navigator.userAgent)
const notMac = () => false
const unchanging = () => () => {}

/**
 * A shortcut's keys as the visitor's computer names them: ["Alt", "Shift", "S"]
 * reads ⌥ Option, ⇧ Shift, S on a Mac. Pre-rendered pages are written with Alt
 * and Shift and switch once they hydrate.
 */
export function useShortcutKeys(keys) {
  const mac = useSyncExternalStore(unchanging, isMac, notMac)
  return mac ? keys.map((key) => MAC_KEYS[key] ?? key) : keys
}
