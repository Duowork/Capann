import { useId, useState } from 'react'
import { PlusCircle } from '@phosphor-icons/react'

/**
 * Questions on hairlines (`cp-acc`). Each item opens on its own; the
 * PlusCircle turns 45° into an X and the answer's height animates (the
 * grid-rows trick). A closed answer is `inert`, so it is out of the tab order
 * and hidden from screen readers.
 *
 * `items`: [{ id, title, content }]; `defaultOpen`: ids open at first.
 */
export default function Accordion({ items, defaultOpen = [], headingLevel = 3, className = '' }) {
  const [open, setOpen] = useState(() => new Set(defaultOpen))
  const toggle = (id) =>
    setOpen((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <div className={`cp-acc ${className}`.trim()}>
      {items.map((item) => (
        <AccordionItem key={item.id} item={item} open={open.has(item.id)} onToggle={() => toggle(item.id)} headingLevel={headingLevel} />
      ))}
    </div>
  )
}

function AccordionItem({ item, open, onToggle, headingLevel }) {
  const id = useId()
  const Heading = `h${headingLevel}`
  return (
    <div className={`cp-acc__item${open ? ' is-open' : ''}`}>
      <Heading className="m-0">
        <button type="button" id={`${id}-button`} aria-expanded={open} aria-controls={`${id}-panel`} onClick={onToggle} className="cp-acc__btn">
          {item.title}
          <PlusCircle aria-hidden="true" />
        </button>
      </Heading>
      <div id={`${id}-panel`} role="region" aria-labelledby={`${id}-button`} inert={!open} className="cp-acc__panel">
        <div>
          {typeof item.content === 'string' ? <p className="cp-acc__answer">{item.content}</p> : item.content}
        </div>
      </div>
    </div>
  )
}
