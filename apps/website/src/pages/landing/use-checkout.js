import { useEffect, useRef, useState } from 'react'

/** Shown when checkout didn't open and the API gave no message of its own. */
export const CHECKOUT_FAILED = 'Checkout didn’t open. Try again in a moment.'

/**
 * Sends this tab to Bachs' checkout. `open(start)` stays busy while `start`
 * finds the checkout's URL (`start(signal)` resolves with it, or with null when
 * there is none to open) and while the browser leaves for it. It resolves with
 * true once this page is on its way out (or gone), false when there was nothing
 * to open, and rejects when checkout didn't open. Going back to this page from
 * checkout resets it.
 */
export function useCheckout() {
  const requestRef = useRef(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    // Going back from checkout can restore this page exactly as it was left.
    function onPageShow(event) {
      if (event.persisted) setBusy(false)
    }
    window.addEventListener('pageshow', onPageShow)
    return () => {
      window.removeEventListener('pageshow', onPageShow)
      requestRef.current?.abort()
    }
  }, [])

  async function open(start) {
    const controller = new AbortController()
    requestRef.current = controller
    setBusy(true)
    try {
      const url = await start(controller.signal)
      // Aborted: this page is going away, so there is nothing to show.
      if (controller.signal.aborted) return true
      if (url) {
        window.location.assign(url)
        return true
      }
      setBusy(false)
      return false
    } catch (error) {
      if (controller.signal.aborted) return true
      setBusy(false)
      throw error
    }
  }

  return { busy, open }
}
