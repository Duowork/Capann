import { Keys } from '../../components/ui/Content.jsx'
import { useShortcutKeys } from '../../platform.js'
import DrawnScene from './DrawnScene.jsx'

/**
 * "How it goes": the page's steps, each with its text and its scene side by
 * side (alternating sides from 900px, stacked below). A step can carry a
 * Premium tag and a shortcut.
 */
export default function StepShowcase({ steps, scenes }) {
  return (
    <section className="cp-section" aria-labelledby="ucp-steps-h">
      <div className="cp-col">
        <h2 className="type-section-heading" id="ucp-steps-h">
          How it goes
        </h2>
        <ol className="ucp-steps">
          {steps.map((step, index) => (
            <li key={step.title} className="ucp-step">
              <div className="ucp-step__text">
                <div className="ucp-step__top">
                  <span className="ucp-step__num" aria-hidden="true">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  {step.premium && <span className="lp-tier lp-tier--premium">Premium</span>}
                </div>
                <h3 className="ucp-step__title">{step.title}</h3>
                <p className="ucp-step__p">{step.text}</p>
                {step.shortcut && <StepShortcut shortcut={step.shortcut} />}
              </div>
              <DrawnScene className="ucp-step__scene" svg={scenes[index]} />
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

/** A step's shortcut as 28px keycaps (⌥ Option and ⇧ Shift on a Mac), then what it does. */
function StepShortcut({ shortcut }) {
  return (
    <div className="ucp-step__keys">
      <Keys keys={useShortcutKeys(shortcut.combo)} size="md" />
      <span>{shortcut.label}</span>
    </div>
  )
}
