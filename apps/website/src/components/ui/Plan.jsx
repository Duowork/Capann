import { CheckCircle } from '@phosphor-icons/react'

/**
 * A plan (`cp-plan`): its name, the price (`amount`, then an optional
 * `unit` such as "a month"), what the plan includes (children), and `foot`
 * (the button and a note) pinned to the bottom so the buttons of a row line up.
 * `featured` raises the card; it holds the one primary button. Lay plans out
 * with `cp-plans`.
 */
export function PlanCard({ name, amount, unit, featured = false, foot, className = '', children, ...props }) {
  const classes = ['cp-plan', featured && 'cp-plan--featured', className].filter(Boolean).join(' ')
  return (
    <article className={classes} {...props}>
      <div>
        <h3 className="cp-plan__name">{name}</h3>
        <p className="cp-plan__price">
          <span className="cp-plan__amount">{amount}</span>
          {unit && <span className="cp-plan__unit">{unit}</span>}
        </p>
      </div>
      {children}
      {foot && <div className="cp-plan__foot">{foot}</div>}
    </article>
  )
}

/** What a plan includes (`cp-checks`): one line per item, each after a check. */
export function CheckList({ items }) {
  return (
    <ul className="cp-checks">
      {items.map((item) => (
        <li key={item} className="cp-check">
          <CheckCircle aria-hidden="true" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  )
}
