// What /view-my-links shows about a link: its date, size and time left, and
// copying it. Shared by the list (LinkRow) and the player.

export const DAY_MS = 24 * 60 * 60 * 1000

const uploadedFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/**
 * The upload date and time in the visitor's own format, e.g. "Dec 10, 2026, 1:32 PM".
 *
 * @param {string} iso
 */
export function formatUploaded(iso) {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? 'Unknown date' : uploadedFormat.format(date)
}

/**
 * "840 KB", "12.4 MB", or null when the size is unknown.
 *
 * @param {number} bytes
 */
export function formatSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return null
  const mb = bytes / (1024 * 1024)
  if (mb < 1) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${mb.toFixed(mb < 100 ? 1 : 0)} MB`
}

/**
 * "6d 23h left", "5h 12m left", "42m left", "Under 1m left", then "Expired".
 *
 * @param {number} ms
 */
export function formatRemaining(ms) {
  if (ms <= 0) return 'Expired'
  const totalMinutes = Math.floor(ms / 60_000)
  const days = Math.floor(totalMinutes / 1440)
  const hours = Math.floor((totalMinutes % 1440) / 60)
  const minutes = totalMinutes % 60
  if (days > 0) return `${days}d ${hours}h left`
  if (hours > 0) return `${hours}h ${minutes}m left`
  if (minutes > 0) return `${minutes}m left`
  return 'Under 1m left'
}

/**
 * Copies text to the clipboard; resolves with whether it worked.
 *
 * @param {string} text
 * @returns {Promise<boolean>}
 */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // No async clipboard (older browser or blocked): fall back to a selection.
    const focused = /** @type {HTMLElement | null} */ (document.activeElement)
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.cssText = 'position:fixed;top:0;left:0;opacity:0;'
    document.body.appendChild(area)
    area.select()
    let copied = false
    try {
      copied = document.execCommand('copy')
    } catch {
      copied = false
    }
    area.remove()
    focused?.focus?.()
    return copied
  }
}
