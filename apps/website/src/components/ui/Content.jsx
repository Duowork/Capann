import { Fragment } from 'react'

const BASE = import.meta.env.BASE_URL

/**
 * A shortcut as keycaps (`cp-keys`). The labels are props because they change
 * by platform (⌥ Option on a Mac, Alt elsewhere). `size`: default (40px),
 * `md` (28px), or `inline` (sized to the sentence around it).
 */
export function Keys({ keys, size, className = '' }) {
  const keysClass = size ? `cp-keys cp-keys--${size}` : 'cp-keys'
  const keyClass = size ? `cp-key cp-key--${size}` : 'cp-key'
  return (
    <span className={`${keysClass} ${className}`.trim()}>
      {keys.map((key, index) => (
        <Fragment key={`${key}-${index}`}>
          {index > 0 && <span className="cp-keys__plus">+</span>}
          <kbd className={keyClass}>{key}</kbd>
        </Fragment>
      ))}
    </span>
  )
}

/**
 * A product shot's frame (`cp-shot`): 1600 × 885, rounded, with an inner
 * hairline. Pass the <img> (with its width, height and alt) as children, and
 * a CornerFrame when the shot needs one (the hero only). `lp-shot--tall` in
 * `className` makes it 1520 × 1040. Other attributes go on the <figure>.
 */
export function ProductShot({ className = '', children, ...props }) {
  return (
    <figure className={`cp-shot ${className}`.trim()} {...props}>
      {children}
    </figure>
  )
}

/**
 * A labelled stand-in for a screenshot that hasn't been taken yet (`lp-ph`),
 * inside a ProductShot. `size` is the label line ("Founders shot · 1600 × 885"),
 * `description` the shot's description from the brief, word for word. Replace
 * the whole placeholder with the real <img> once the shot exists.
 */
export function ShotPlaceholder({ size, description, children }) {
  return (
    <div className="lp-ph">
      {children}
      <div className="lp-ph__text">
        <span className="lp-ph__size">{size}</span>
        <p className="lp-ph__desc">{description}</p>
      </div>
    </div>
  )
}

/** A plain list on hairlines (`cp-hlist`). Rows are <HairlineRow>s. */
export function HairlineList({ className = '', children }) {
  return <ul className={`cp-hlist ${className}`.trim()}>{children}</ul>
}

export function HairlineRow({ title, description, meta, children }) {
  return (
    <li className="cp-hlist__row">
      <div className="min-w-0">
        <p className="cp-hlist__title">{title}</p>
        {description && <p className="cp-hlist__desc">{description}</p>}
      </div>
      {meta && <span className="cp-hlist__meta">{meta}</span>}
      {children}
    </li>
  )
}

const BROWSERS = ['chrome', 'edge', 'brave']
const BROWSER_WORDS = {
  hero: 'Works in Chrome, Edge, Brave and other Chromium browsers',
  footer: 'For Chrome, Edge, Brave and other Chromium browsers',
}

/**
 * Where Capann runs: the Chrome, Edge and Brave marks (their own colours,
 * always in that order), then the words. The hero version is one row; in the
 * footer the icons sit above the words.
 */
export function BrowserSupport({ variant = 'hero', className = '' }) {
  return (
    <p className={`cp-browsers ${className}`.trim()}>
      <span className="cp-browsers__icons" aria-hidden="true">
        {BROWSERS.map((name) => (
          <img key={name} src={`${BASE}brand/browsers/${name}.png`} alt="" width="20" height="20" />
        ))}
      </span>
      <span>{BROWSER_WORDS[variant]}</span>
    </p>
  )
}
