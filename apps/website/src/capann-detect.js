import { useSyncExternalStore } from 'react'

// Whether the Capann extension runs on this page. Its content script adds
// <div id="capann-host"> to <html> on every page it runs on, in every build
// (apps/extension/src/content/overlay.tsx), so the page watches for it. Keep
// the id in step with the extension: the root AGENTS.md lists it as a contract.
const HOST_ID = 'capann-host'
// How long after the page loads before "not there yet" means "not installed".
const GRACE_MS = 800

/** 'checking' until it is known, then 'detected' or 'missing' ('missing' can still become 'detected'). */
let state = 'checking'
const listeners = new Set()
let started = false

function set(next) {
  if (state === next) return
  state = next
  listeners.forEach((listener) => listener())
}

const hostPresent = () => Boolean(document.getElementById(HOST_ID))

function start() {
  if (started) return
  started = true
  if (hostPresent()) {
    set('detected')
    return
  }
  // The content script runs once the page is idle, so the host usually arrives just after load.
  const observer = new MutationObserver(() => {
    if (!hostPresent()) return
    observer.disconnect()
    set('detected')
  })
  observer.observe(document.documentElement, { childList: true })

  const decide = () => {
    const loadedAt = performance.getEntriesByType('navigation')[0]?.loadEventEnd || performance.now()
    const wait = Math.max(0, GRACE_MS - (performance.now() - loadedAt))
    setTimeout(() => {
      if (state === 'checking') set('missing')
    }, wait)
  }
  if (document.readyState === 'complete') decide()
  else window.addEventListener('load', decide, { once: true })
}

function subscribe(listener) {
  start()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** 'checking', 'detected' or 'missing'. Pages rendered ahead of time see 'checking'. */
export function useCapannStatus() {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => 'checking',
  )
}
