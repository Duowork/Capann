import { useEffect, useRef } from 'react'

/**
 * A row of tabs on a hairline (`cp-tabs`), each a fill icon and a label.
 * Controlled: `selected` is a tab's id, `onSelect(id)` changes it.
 *
 * Roving tabindex: only the selected tab is in the tab order. Left and Right
 * move and select (wrapping), Home and End jump to the ends. On phones the row
 * scrolls sideways, and the selected tab is scrolled into view.
 *
 * Render the selected tab's panel with <TabPanel>, with the same `idPrefix`.
 */
export default function Tabs({ label, idPrefix, tabs, selected, onSelect, className = '' }) {
  const listRef = useRef(null)
  const tabRefs = useRef(new Map())
  const moved = useRef(false)

  // Keep the selected tab inside the row after a change (never on first render,
  // and only sideways, so the page itself doesn't scroll).
  useEffect(() => {
    if (!moved.current) return
    const list = listRef.current
    const tab = tabRefs.current.get(selected)
    if (!list || !tab) return
    const start = tab.offsetLeft - list.offsetLeft
    const end = start + tab.offsetWidth
    if (start < list.scrollLeft) list.scrollLeft = start
    else if (end > list.scrollLeft + list.clientWidth) list.scrollLeft = end - list.clientWidth
  }, [selected])

  function select(id, focus) {
    moved.current = true
    onSelect(id)
    if (focus) tabRefs.current.get(id)?.focus()
  }

  function onKeyDown(event) {
    const index = tabs.findIndex((tab) => tab.id === selected)
    const last = tabs.length - 1
    const next = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    select(tabs[next].id, true)
  }

  return (
    <div ref={listRef} role="tablist" aria-label={label} onKeyDown={onKeyDown} className={`cp-tabs ${className}`.trim()}>
      {tabs.map(({ id, label: tabLabel, icon: Icon }) => {
        const isSelected = id === selected
        return (
          <button
            key={id}
            ref={(node) => {
              if (node) tabRefs.current.set(id, node)
              else tabRefs.current.delete(id)
            }}
            type="button"
            role="tab"
            id={tabId(idPrefix, id)}
            aria-selected={isSelected}
            // Only the selected tab's panel is rendered.
            aria-controls={isSelected ? tabPanelId(idPrefix, id) : undefined}
            tabIndex={isSelected ? 0 : -1}
            onClick={() => select(id, false)}
            className="cp-tab"
          >
            {Icon && <Icon aria-hidden="true" />}
            {tabLabel}
          </button>
        )
      })}
    </div>
  )
}

const tabId = (prefix, id) => `${prefix}-tab-${id}`
const tabPanelId = (prefix, id) => `${prefix}-panel-${id}`

/** The selected tab's panel. Focusable, so keyboard users can reach plain-text panels. */
export function TabPanel({ idPrefix, tabId: id, className = 'cp-tabpanel', children }) {
  return (
    <div role="tabpanel" id={tabPanelId(idPrefix, id)} aria-labelledby={tabId(idPrefix, id)} tabIndex={0} className={className}>
      {children}
    </div>
  )
}
