import { useEffect } from 'react'
import tokens from '@capann/design/tokens.json'
import Logo from '../components/Logo.jsx'

// /foundations, in dev only (App.jsx leaves it out of the production build): the
// redesign's reference sheet, both themes side by side, to compare with the
// design's preview. Built from tokens.json, so it lists whatever the tokens hold.
// The three buttons are styled here until Phase 2 brings the Button component.

const COLOURS = tokens.color.tokens.map((token) => token.name)
const RADII = tokens.radius.tokens.map((token) => token.name)
const TYPE_STYLES = tokens.type.groups.flatMap((group) => group.styles).filter((style) => !style.name.endsWith('-phone'))

const BUTTON = 'min-h-11 px-5 rounded-full type-button cursor-pointer transition-[background-color] duration-(--duration-fast)'

function Pane({ theme }) {
  return (
    <section data-theme={theme} aria-label={`${theme} theme`} className="bg-page text-body p-12">
      <p className="type-caption font-medium text-muted mb-5">{theme} theme</p>
      <Logo />
      <h2 className="type-section-heading mt-8 mb-3">Foundations</h2>
      <p className="type-lead measure">
        Running copy is Sora light. Links are{' '}
        <a className="text-link" href="/">
          underlined text
        </a>
        , and focus draws a violet ring.
      </p>

      <div className="flex flex-wrap gap-3 my-7">
        <button type="button" className={`${BUTTON} bg-violet text-on-violet hover:bg-violet-hover`}>
          Get Capann free
        </button>
        <button type="button" className={`${BUTTON} bg-fill-soft text-primary hover:bg-fill-soft-hover`}>
          See it on a sample page
        </button>
        <button type="button" className={`${BUTTON} bg-mint text-on-mint hover:bg-mint-hover`}>
          Save
        </button>
      </div>

      <ul className="grid grid-cols-3 gap-x-4 gap-y-2.5 my-6 p-0 list-none">
        {COLOURS.map((name) => (
          <li key={name} className="flex items-center gap-2.5 type-caption text-muted">
            <span
              className="size-7 flex-none rounded-xs ring-1 ring-inset ring-hairline"
              style={{ background: `var(--${name})` }}
            />
            {name}
          </li>
        ))}
      </ul>

      <ul className="flex flex-wrap gap-2.5 mt-6 mb-9 p-0 list-none">
        {RADII.map((name) => (
          <li
            key={name}
            className="w-24 h-16 grid place-items-center bg-surface text-[11px] text-muted"
            style={{ borderRadius: `var(--${name})` }}
          >
            {name}
          </li>
        ))}
      </ul>

      {TYPE_STYLES.map((style) => (
        <div key={style.name} className="mb-[22px]">
          <p className="type-caption text-muted mb-1.5">{style.name}</p>
          <p className={`type-${style.name} text-primary`}>{style.sample}</p>
        </div>
      ))}
    </section>
  )
}

export default function FoundationsPage() {
  useEffect(() => {
    document.title = 'Foundations · Capann'
  }, [])

  return (
    <main className="grid md:grid-cols-2">
      <h1 className="sr-only">Capann foundations</h1>
      <Pane theme="dark" />
      <Pane theme="light" />
    </main>
  )
}
